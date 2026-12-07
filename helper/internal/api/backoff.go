// SPDX-License-Identifier: AGPL-3.0-only

package api

import (
	"errors"
	"net/http"
	"strconv"
	"time"

	protocol "github.com/henriquefps/openlive/packages/protocol/go"
)

// QuotaWait is how long to wait after a quota refusal (close 1013, or 503 do_quota_exceeded,
// PROTOCOL.md 1.15), plus up to 20 % of jitter. Same as the TS client's
// QUOTA_RETRY_MS: Cloudflare documents a reset at 00:00 UTC, but a block has outlasted it, so
// the helper keeps trying, slowly.
const QuotaWait = 15 * time.Minute

// closeTryAgainLater is the standard close code 1013 "try again later".
const closeTryAgainLater = 1013

// IsQuota reports whether err asks to wait long: the limits brake or a circuit breaker
// (close 1013 with limits_brake or circuit_breaker), Cloudflare's quota (1013, or 503
// do_quota_exceeded) or an error reply do_quota_exceeded before the close.
func IsQuota(err error) bool {
	var apiErr *Error
	var replyErr *ReplyError
	var closeErr *CloseError
	switch {
	case errors.As(err, &apiErr):
		return apiErr.Status == http.StatusServiceUnavailable && apiErr.Payload.Code == protocol.ErrorCodeDoQuotaExceeded
	case errors.As(err, &replyErr):
		return replyErr.Payload.Code == protocol.ErrorCodeDoQuotaExceeded
	case errors.As(err, &closeErr):
		return closeErr.Code == closeTryAgainLater
	}
	return false
}

// QuotaReason is the reason the user sees for a quota wait: limits_brake, circuit_breaker,
// or do_quota_exceeded.
func QuotaReason(err error) string {
	var closeErr *CloseError
	if errors.As(err, &closeErr) && closeErr.Reason != "" {
		return closeErr.Reason
	}
	return string(protocol.ErrorCodeDoQuotaExceeded)
}

// Jitter spreads d between half and all of it (full jitter, like the TS client's
// backoffDelay); random is in [0, 1).
func Jitter(d time.Duration, random func() float64) time.Duration {
	return time.Duration(float64(d) * (0.5 + random()*0.5))
}

// HubBackoff is the ceiling of the wait before reconnecting after attempt failures in a
// row: 1 s doubling up to 30 s. HubDelay spreads it.
func HubBackoff(attempt int) time.Duration {
	d := time.Second << min(max(attempt, 0), 5)
	return min(d, 30*time.Second)
}

// RetryDelay is the wait before the next try after err, the attempt-th failure in a row:
// QuotaWait plus up to 20 % of jitter for a quota refusal (never less than its Retry-After),
// else the exponential backoff with jitter.
func RetryDelay(err error, attempt int, random func() float64) time.Duration {
	if IsQuota(err) {
		d := time.Duration(float64(QuotaWait) * (1 + random()*0.2))
		var apiErr *Error
		if errors.As(err, &apiErr) {
			d = max(d, apiErr.RetryAfter)
			if ms := apiErr.Payload.RetryAfterMs; ms != nil {
				d = max(d, time.Duration(*ms)*time.Millisecond)
			}
		}
		return d
	}
	return Jitter(HubBackoff(attempt), random)
}

// parseRetryAfter reads a Retry-After in seconds; the HTTP-date form and bad values give 0.
func parseRetryAfter(h http.Header) time.Duration {
	n, err := strconv.Atoi(h.Get("Retry-After"))
	if err != nil || n <= 0 {
		return 0
	}
	return time.Duration(n) * time.Second
}
