package metadata

import (
	"context"
	"errors"
	"fmt"
	"io"
	"mime"
	"net"
	"net/http"
	"net/netip"
	"net/url"
	"strings"
	"time"

	"github.com/PuerkitoBio/goquery"
)

type Result struct{ Title, Description, ThumbnailURL string }
type Fetcher interface {
	Fetch(context.Context, string) (Result, error)
}
type Extractor struct{ client *http.Client }

const maxBody = 2 << 20

var deniedPrefixes = []netip.Prefix{
	netip.MustParsePrefix("0.0.0.0/8"), netip.MustParsePrefix("100.64.0.0/10"), netip.MustParsePrefix("192.0.0.0/24"), netip.MustParsePrefix("192.0.2.0/24"), netip.MustParsePrefix("192.88.99.0/24"), netip.MustParsePrefix("198.18.0.0/15"), netip.MustParsePrefix("198.51.100.0/24"), netip.MustParsePrefix("203.0.113.0/24"), netip.MustParsePrefix("240.0.0.0/4"),
	netip.MustParsePrefix("2001::/23"), netip.MustParsePrefix("2001:db8::/32"), netip.MustParsePrefix("2002::/16"), netip.MustParsePrefix("64:ff9b::/96"), netip.MustParsePrefix("64:ff9b:1::/48"),
}

func PublicIP(ip netip.Addr) bool {
	ip = ip.Unmap()
	if !ip.IsValid() || !ip.IsGlobalUnicast() || ip.IsPrivate() || ip.IsLoopback() || ip.IsLinkLocalUnicast() {
		return false
	}
	// Public IPv6 currently uses 2000::/3; reject local and transition ranges.
	if ip.Is6() && !netip.MustParsePrefix("2000::/3").Contains(ip) {
		return false
	}
	for _, p := range deniedPrefixes {
		if p.Contains(ip) {
			return false
		}
	}
	return true
}
func validateTarget(u *url.URL) error {
	if u.Scheme != "http" && u.Scheme != "https" || u.Hostname() == "" || u.User != nil {
		return errors.New("unsafe URL")
	}
	if p := u.Port(); p != "" && p != "80" && p != "443" {
		return errors.New("metadata supports only ports 80 and 443")
	}
	return nil
}
func safeDial(ctx context.Context, network, address string) (net.Conn, error) {
	d := net.Dialer{Timeout: 5 * time.Second}
	return resolveAndDial(ctx, network, address, net.DefaultResolver.LookupNetIP, d.DialContext)
}

func resolveAndDial(ctx context.Context, network, address string,
	lookup func(context.Context, string, string) ([]netip.Addr, error),
	dial func(context.Context, string, string) (net.Conn, error),
) (net.Conn, error) {
	host, port, e := net.SplitHostPort(address)
	if e != nil {
		return nil, e
	}
	addresses, e := lookup(ctx, "ip", host)
	if e != nil {
		return nil, errors.New("DNS lookup failed")
	}
	if len(addresses) == 0 {
		return nil, errors.New("no DNS addresses")
	}
	// Validate every answer and connect directly to a checked IP. No second DNS lookup.
	for _, ip := range addresses {
		if !PublicIP(ip) {
			return nil, errors.New("non-public destination blocked")
		}
	}
	for _, ip := range addresses {
		conn, err := dial(ctx, network, net.JoinHostPort(ip.String(), port))
		if err == nil {
			return conn, nil
		}
	}
	return nil, errors.New("destination unreachable")
}
func New(timeout time.Duration) *Extractor {
	transport := &http.Transport{Proxy: nil, DialContext: safeDial, TLSHandshakeTimeout: 5 * time.Second, ResponseHeaderTimeout: 8 * time.Second, MaxResponseHeaderBytes: 64 << 10, DisableKeepAlives: true}
	return &Extractor{client: &http.Client{Transport: transport, Timeout: timeout, CheckRedirect: func(req *http.Request, via []*http.Request) error {
		if len(via) >= 5 {
			return errors.New("too many redirects")
		}
		return validateTarget(req.URL)
	}}}
}
func (e *Extractor) Fetch(ctx context.Context, raw string) (Result, error) {
	normalized, err := Normalize(raw)
	if err != nil {
		return Result{}, err
	}
	u, _ := url.Parse(normalized)
	if err = validateTarget(u); err != nil {
		return Result{}, err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, normalized, nil)
	if err != nil {
		return Result{}, err
	}
	req.Header.Set("User-Agent", "StashMetadata/1.0")
	req.Header.Set("Accept", "text/html, application/xhtml+xml")
	res, err := e.client.Do(req)
	if err != nil {
		return Result{}, errors.New("metadata request failed")
	}
	defer res.Body.Close()
	if res.StatusCode < 200 || res.StatusCode >= 300 {
		return Result{}, fmt.Errorf("page returned HTTP %d", res.StatusCode)
	}
	ct, _, err := mime.ParseMediaType(res.Header.Get("Content-Type"))
	if err != nil || (ct != "text/html" && ct != "application/xhtml+xml") {
		return Result{}, errors.New("page is not HTML")
	}
	b, err := io.ReadAll(io.LimitReader(res.Body, maxBody+1))
	if err != nil {
		return Result{}, errors.New("page read failed")
	}
	if len(b) > maxBody {
		return Result{}, errors.New("page exceeds size limit")
	}
	return parse(strings.NewReader(string(b)), res.Request.URL)
}
func parse(reader io.Reader, base *url.URL) (Result, error) {
	doc, err := goquery.NewDocumentFromReader(reader)
	if err != nil {
		return Result{}, err
	}
	values := map[string]string{}
	doc.Find("meta").Each(func(_ int, s *goquery.Selection) {
		key, _ := s.Attr("property")
		if key == "" {
			key, _ = s.Attr("name")
		}
		key = strings.ToLower(key)
		v, _ := s.Attr("content")
		if values[key] == "" {
			values[key] = strings.TrimSpace(v)
		}
	})
	first := func(v ...string) string {
		for _, s := range v {
			if s = strings.TrimSpace(s); s != "" {
				return s
			}
		}
		return ""
	}
	r := Result{Title: first(values["og:title"], values["twitter:title"], doc.Find("title").First().Text()), Description: first(values["og:description"], values["twitter:description"], values["description"])}
	image := first(values["og:image"], values["twitter:image"], values["twitter:image:src"])
	if image == "" {
		image, _ = doc.Find(`link[rel="image_src"]`).First().Attr("href")
	}
	if u, e := url.Parse(image); e == nil && image != "" {
		u = base.ResolveReference(u)
		if validateTarget(u) == nil {
			if ip, e := netip.ParseAddr(u.Hostname()); e != nil || PublicIP(ip) {
				r.ThumbnailURL = u.String()
			}
		}
	}
	r.Title = truncate(r.Title, 2000)
	r.Description = truncate(r.Description, 10000)
	if len(r.ThumbnailURL) > 8192 {
		r.ThumbnailURL = ""
	}
	return r, nil
}
func truncate(s string, n int) string {
	r := []rune(s)
	if len(r) > n {
		return string(r[:n])
	}
	return s
}
