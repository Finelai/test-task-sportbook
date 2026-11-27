package main

import (
	"testing"
	"time"
)

func TestGenerationInterval(t *testing.T) {
	for _, tc := range []struct {
		value   string
		want    time.Duration
		invalid bool
	}{
		{"", 5 * time.Second, false}, {"1h", time.Hour, false}, {"0s", 0, true}, {"-1s", 0, true}, {"wrong", 0, true},
	} {
		got, err := generationInterval(tc.value)
		if (err != nil) != tc.invalid || got != tc.want {
			t.Errorf("%q: got %s, error %v", tc.value, got, err)
		}
	}
}

func TestOfferConfig(t *testing.T) {
	for _, tc := range []struct {
		delta, ttl string
		wantDelta  int64
		wantTTL    time.Duration
		invalid    bool
	}{
		{"", "", 50, time.Minute, false}, {"0.25", "30s", 25, 30 * time.Second, false}, {"0", "1m", 0, time.Minute, false},
		{"-1", "1m", 0, 0, true}, {"0.001", "1m", 0, 0, true}, {"nan", "1m", 0, 0, true}, {"1", "0s", 0, 0, true},
	} {
		got, err := offerConfig(tc.delta, tc.ttl)
		if (err != nil) != tc.invalid {
			t.Errorf("%q %q: %v", tc.delta, tc.ttl, err)
			continue
		}
		if !tc.invalid && (got.MaxOddsDifferenceHundredths != tc.wantDelta || got.OfferTTL != tc.wantTTL) {
			t.Errorf("%q %q: %+v", tc.delta, tc.ttl, got)
		}
	}
}
