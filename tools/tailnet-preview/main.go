// A development-only Tailscale node that forwards one private listener to KelasWastra.
package main

import (
	"context"
	"flag"
	"fmt"
	"log"
	"net"
	"net/http"
	"net/http/httputil"
	"net/url"
	"os"
	"os/signal"
	"path/filepath"
	"syscall"
	"time"

	"tailscale.com/tsnet"
)

func main() {
	state := flag.String("state-dir", "", "private directory outside the repository for node credentials")
	hostname := flag.String("hostname", "kelaswastra-preview", "name shown in the Tailscale device list")
	flag.Parse()
	if *state == "" {
		log.Fatal("--state-dir is required; keep credentials outside the repository")
	}
	dir, err := filepath.Abs(*state)
	if err != nil {
		log.Fatal(err)
	}
	if err := os.MkdirAll(dir, 0700); err != nil {
		log.Fatal(err)
	}
	if err := os.Chmod(dir, 0700); err != nil {
		log.Fatal(err)
	}
	// Enrollment is interactive: do not inherit another task's authentication keys.
	for _, key := range []string{"TS_AUTHKEY", "TS_CLIENT_ID", "TS_CLIENT_SECRET"} {
		_ = os.Unsetenv(key)
	}
	srv := &tsnet.Server{Dir: dir, Hostname: *hostname, UserLogf: log.Printf}
	if err := srv.Start(); err != nil {
		log.Fatal(err)
	}
	defer srv.Close()
	listener, err := srv.Listen("tcp", ":3000")
	if err != nil {
		log.Fatal(err)
	}
	defer listener.Close()
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	go func() {
		status, err := srv.Up(ctx)
		if err != nil {
			if ctx.Err() == nil {
				log.Printf("Tailscale connection: %v", err)
			}
			return
		}
		for _, ip := range status.TailscaleIPs {
			if ip.Is4() {
				log.Printf("KELASWASTRA_READY http://%s:3000", ip)
			}
		}
	}()
	target, _ := url.Parse("http://127.0.0.1:3000")
	proxy := httputil.NewSingleHostReverseProxy(target)
	proxy.Transport = &http.Transport{
		Proxy:                 nil,
		DialContext:           (&net.Dialer{Timeout: 5 * time.Second, KeepAlive: 30 * time.Second}).DialContext,
		ResponseHeaderTimeout: 45 * time.Second,
		IdleConnTimeout:       90 * time.Second,
	}
	proxy.ErrorHandler = func(w http.ResponseWriter, r *http.Request, err error) {
		log.Printf("Local preview unavailable: %v", err)
		http.Error(w, "KelasWastra belum dapat dimuat. Coba kembali sebentar lagi.", http.StatusBadGateway)
	}
	web := &http.Server{Handler: proxy, ReadHeaderTimeout: 10 * time.Second, IdleTimeout: 90 * time.Second}
	go func() {
		<-ctx.Done()
		c, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		_ = web.Shutdown(c)
	}()
	fmt.Println("Private app listener prepared; waiting for Tailscale authentication.")
	if err := web.Serve(listener); err != nil && err != http.ErrServerClosed {
		log.Fatal(err)
	}
}
