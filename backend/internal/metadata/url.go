package metadata

import (
	"errors"
	"net"
	"net/url"
	"strconv"
	"strings"
)

func Normalize(raw string) (string, error) {
	if len(raw) > 8192 {
		return "", errors.New("URL is too long")
	}
	u, e := url.Parse(strings.TrimSpace(raw))
	if e != nil {
		return "", errors.New("invalid URL")
	}
	u.Scheme = strings.ToLower(u.Scheme)
	if (u.Scheme != "http" && u.Scheme != "https") || u.Hostname() == "" || u.User != nil || u.Opaque != "" {
		return "", errors.New("an absolute HTTP(S) URL without credentials is required")
	}
	host := strings.ToLower(u.Hostname())
	if strings.ContainsAny(host, "%\\\x00\r\n\t ") {
		return "", errors.New("invalid hostname")
	}
	port := u.Port()
	if port != "" {
		p, e := strconv.Atoi(port)
		if e != nil || p < 1 || p > 65535 {
			return "", errors.New("invalid port")
		}
	}
	if (u.Scheme == "http" && port == "80") || (u.Scheme == "https" && port == "443") {
		port = ""
	}
	if port != "" {
		u.Host = net.JoinHostPort(host, port)
	} else if strings.Contains(host, ":") {
		u.Host = "[" + host + "]"
	} else {
		u.Host = host
	}
	u.Fragment = ""
	u.RawFragment = ""
	if u.Path == "" {
		u.Path = "/"
	}
	return u.String(), nil
}
