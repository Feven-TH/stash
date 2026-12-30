package metadata

import (
	"context"
	"net"
	"net/http"
	"net/http/httptest"
	"net/netip"
	"net/url"
	"strings"
	"testing"
	"time"
)

func TestNormalize(t *testing.T) {
	for _, tc := range []struct{ in, want string }{{" HTTPS://EXAMPLE.COM:443/a?b=2&a=1#frag ", "https://example.com/a?b=2&a=1"}, {"https://example.com", "https://example.com/"}, {"https://example.com/a%2Fb?token=x&token=y", "https://example.com/a%2Fb?token=x&token=y"}, {"http://[::1]:80/", "http://[::1]/"}} {
		got, e := Normalize(tc.in)
		if e != nil || got != tc.want {
			t.Errorf("%q => %q, %v", tc.in, got, e)
		}
	}
	for _, raw := range []string{"file:///etc/passwd", "javascript:alert(1)", "//example.com", "https://u:p@example.com", "https://example.com:99999", "http://"} {
		if _, e := Normalize(raw); e == nil {
			t.Errorf("accepted %q", raw)
		}
	}
}
func TestPublicIP(t *testing.T) {
	for _, raw := range []string{"127.0.0.1", "10.0.0.1", "172.16.0.1", "192.168.0.1", "169.254.169.254", "100.100.100.200", "0.0.0.0", "224.0.0.1", "240.1.1.1", "198.18.0.1", "192.0.2.1", "::1", "::ffff:127.0.0.1", "fc00::1", "fe80::1", "64:ff9b::7f00:1", "2002:7f00:1::", "2001:db8::1"} {
		if PublicIP(netip.MustParseAddr(raw)) {
			t.Errorf("accepted %s", raw)
		}
	}
	for _, raw := range []string{"8.8.8.8", "1.1.1.1", "2606:4700:4700::1111"} {
		if !PublicIP(netip.MustParseAddr(raw)) {
			t.Errorf("blocked public %s", raw)
		}
	}
}
func TestExtractionFallbacks(t *testing.T) {
	base, _ := url.Parse("https://example.com/path/page")
	r, e := parse(strings.NewReader(`<title>HTML</title><meta property="og:title" content="OG"><meta name="twitter:description" content="Twitter description"><meta property="og:image" content="../img.jpg">`), base)
	if e != nil || r.Title != "OG" || r.Description != "Twitter description" || r.ThumbnailURL != "https://example.com/img.jpg" {
		t.Fatalf("%+v %v", r, e)
	}
	r, e = parse(strings.NewReader(`<title>HTML</title><meta name="description" content="fallback"><meta property="og:image" content="file:///secret">`), base)
	if e != nil || r.Title != "HTML" || r.Description != "fallback" || r.ThumbnailURL != "" {
		t.Fatalf("%+v %v", r, e)
	}
}
func TestSSRFAndRedirectValidation(t *testing.T) {
	extractor := New(time.Second)
	for _, raw := range []string{"http://127.0.0.1/", "http://[::1]/", "http://169.254.169.254/", "http://localhost/", "http://example.com:22/", "file:///etc/passwd"} {
		if _, e := extractor.Fetch(context.Background(), raw); e == nil {
			t.Errorf("fetched unsafe %s", raw)
		}
	}
	req, _ := http.NewRequest("GET", "http://127.0.0.1:22/", nil)
	if extractor.client.CheckRedirect(req, nil) == nil {
		t.Fatal("unsafe redirect allowed")
	}
	req, _ = http.NewRequest("GET", "https://example.com/", nil)
	if extractor.client.CheckRedirect(req, make([]*http.Request, 5)) == nil {
		t.Fatal("redirect limit ignored")
	}
	// Requests connect through safeDial after redirect validation, including same-host redirects.
	transport := extractor.client.Transport.(*http.Transport)
	if transport.Proxy != nil || transport.DialContext == nil || !transport.DisableKeepAlives {
		t.Fatal("unsafe transport configuration")
	}
}
func TestFetchLimits(t *testing.T) {
	// Test HTTP parsing/limits through an explicitly injected test-only transport.
	for _, tc := range []struct {
		name    string
		handler http.HandlerFunc
		ok      bool
	}{
		{"html", func(w http.ResponseWriter, r *http.Request) {
			w.Header().Set("Content-Type", "text/html")
			_, _ = w.Write([]byte("<title>Hello</title>"))
		}, true},
		{"status", func(w http.ResponseWriter, r *http.Request) { w.WriteHeader(403) }, false},
		{"binary", func(w http.ResponseWriter, r *http.Request) { w.Header().Set("Content-Type", "application/pdf") }, false},
		{"oversized", func(w http.ResponseWriter, r *http.Request) {
			w.Header().Set("Content-Type", "text/html")
			_, _ = w.Write([]byte(strings.Repeat("x", maxBody+1)))
		}, false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			server := httptest.NewServer(tc.handler)
			defer server.Close()
			ex := New(time.Second)
			ex.client.Transport = &http.Transport{DialContext: func(ctx context.Context, n, a string) (net.Conn, error) {
				return (&net.Dialer{}).DialContext(ctx, n, strings.TrimPrefix(server.URL, "http://"))
			}}
			_, e := ex.Fetch(context.Background(), "http://example.com/")
			if (e == nil) != tc.ok {
				t.Fatalf("error=%v", e)
			}
		})
	}
}

func TestDNSRebindingAndMixedAnswers(t *testing.T) {
	for _, mixed := range []bool{false, true} {
		lookups, dials := 0, 0
		lookup := func(ctx context.Context, network, host string) ([]netip.Addr, error) {
			lookups++
			if host != "rebind.example" {
				t.Fatalf("unexpected lookup: %s", host)
			}
			// A second lookup would return a private address.
			if lookups > 1 {
				return []netip.Addr{netip.MustParseAddr("127.0.0.1")}, nil
			}
			ips := []netip.Addr{netip.MustParseAddr("8.8.8.8")}
			if mixed {
				ips = append(ips, netip.MustParseAddr("10.0.0.1"))
			}
			return ips, nil
		}
		left, right := net.Pipe()
		dial := func(ctx context.Context, network, address string) (net.Conn, error) {
			dials++
			if address != "8.8.8.8:443" {
				t.Fatalf("unpinned dial: %s", address)
			}
			return left, nil
		}
		conn, e := resolveAndDial(context.Background(), "tcp", "rebind.example:443", lookup, dial)
		if mixed {
			if e == nil || dials != 0 {
				t.Fatal("mixed private/public DNS answers were used")
			}
		} else {
			if e != nil || dials != 1 || lookups != 1 {
				t.Fatal("DNS result was not pinned", e)
			}
			_ = conn.Close()
		}
		_ = left.Close()
		_ = right.Close()
	}
}
