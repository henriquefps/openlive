// SPDX-License-Identifier: AGPL-3.0-only

package api

import (
	"fmt"
	"net/http"
	"testing"
	"time"

	protocol "github.com/henriquefps/openlive/packages/protocol/go"
)

func TestIsQuota(t *testing.T) {
	ms := 90_000
	cases := []struct {
		name string
		err  error
		want bool
	}{
		{"close 1013", &CloseError{Code: 1013, Reason: "limits_brake"}, true},
		{"wrapped close 1013", fmt.Errorf("hub: %w", &CloseError{Code: 1013, Reason: "circuit_breaker"}), true},
		{"503 do_quota_exceeded", &Error{Status: 503, Payload: protocol.ErrorPayload{Code: protocol.ErrorCodeDoQuotaExceeded, RetryAfterMs: &ms}}, true},
		{"error reply do_quota_exceeded", &ReplyError{Payload: protocol.ErrorPayload{Code: protocol.ErrorCodeDoQuotaExceeded}}, true},
		{"plain 503", &Error{Status: 503}, false},
		{"close 1006", &CloseError{Code: 1006}, false},
		{"network", fmt.Errorf("dial tcp: refused"), false},
	}
	for _, c := range cases {
		if got := IsQuota(c.err); got != c.want {
			t.Errorf("%s: IsQuota = %v, want %v", c.name, got, c.want)
		}
	}
}

func TestRetryDelayQuotaWaitsFifteenMinutesWithJitter(t *testing.T) {
	err := &CloseError{Code: 1013, Reason: "limits_brake"}
	lo := RetryDelay(err, 0, func() float64 { return 0 })
	hi := RetryDelay(err, 7, func() float64 { return 0.999 })
	if lo != QuotaWait {
		t.Errorf("lowest quota wait = %v, want %v", lo, QuotaWait)
	}
	if hi < QuotaWait || hi > QuotaWait+QuotaWait/5 {
		t.Errorf("highest quota wait = %v, want within 20%% above %v", hi, QuotaWait)
	}
}

func TestRetryDelayHonoursRetryAfter(t *testing.T) {
	err := &Error{Status: 503, Payload: protocol.ErrorPayload{Code: protocol.ErrorCodeDoQuotaExceeded}, RetryAfter: time.Hour}
	if got := RetryDelay(err, 0, func() float64 { return 0 }); got != time.Hour {
		t.Errorf("delay = %v, want the 1 h Retry-After", got)
	}
}

func TestRetryDelayBackoffIsJittered(t *testing.T) {
	err := fmt.Errorf("network")
	for attempt, ceiling := range []time.Duration{1, 2, 4, 8, 16, 30, 30, 30} {
		ceiling *= time.Second
		lo := RetryDelay(err, attempt, func() float64 { return 0 })
		hi := RetryDelay(err, attempt, func() float64 { return 0.9999 })
		if lo != ceiling/2 {
			t.Errorf("attempt %d: lowest = %v, want %v", attempt, lo, ceiling/2)
		}
		if hi <= lo || hi > ceiling {
			t.Errorf("attempt %d: highest = %v, want within (%v, %v]", attempt, hi, lo, ceiling)
		}
	}
}

func TestParseRetryAfter(t *testing.T) {
	h := http.Header{}
	if parseRetryAfter(h) != 0 {
		t.Error("no header should give 0")
	}
	h.Set("Retry-After", "120")
	if got := parseRetryAfter(h); got != 2*time.Minute {
		t.Errorf("got %v", got)
	}
	h.Set("Retry-After", "Wed, 21 Oct 2026 07:28:00 GMT")
	if parseRetryAfter(h) != 0 {
		t.Error("the date form is ignored")
	}
}
