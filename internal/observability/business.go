package observability

import (
	"context"
	"time"

	"github.com/prometheus/client_golang/prometheus"
)

type PendingStore interface {
	PendingStats(context.Context) (int64, float64, error)
}
type pendingCollector struct {
	store              PendingStore
	gate               chan struct{}
	count, age, failed *prometheus.Desc
}

func NewBets(store PendingStore) *Metrics {
	m := New()
	collector := &pendingCollector{
		store:  store,
		gate:   make(chan struct{}, 1),
		count:  prometheus.NewDesc("bets_pending_count", "Number of pending bets in the database.", nil, nil),
		age:    prometheus.NewDesc("bets_pending_oldest_age_seconds", "Age of the oldest pending bet in seconds.", nil, nil),
		failed: prometheus.NewDesc("bets_pending_collection_error", "Whether collecting pending bets from the database failed.", nil, nil),
	}
	m.registry.MustRegister(collector)
	return m
}
func (c *pendingCollector) Describe(ch chan<- *prometheus.Desc) {
	ch <- c.count
	ch <- c.age
	ch <- c.failed
}
func (c *pendingCollector) Collect(ch chan<- prometheus.Metric) {
	// Do not queue concurrent database collections behind an already slow scrape.
	select {
	case c.gate <- struct{}{}:
		defer func() { <-c.gate }()
	default:
		ch <- prometheus.MustNewConstMetric(c.failed, prometheus.GaugeValue, 1)
		return
	}
	ctx, cancel := context.WithTimeout(context.Background(), time.Second)
	defer cancel()
	count, age, err := c.store.PendingStats(ctx)
	if err != nil {
		ch <- prometheus.MustNewConstMetric(c.failed, prometheus.GaugeValue, 1)
		return
	}
	ch <- prometheus.MustNewConstMetric(c.count, prometheus.GaugeValue, float64(count))
	ch <- prometheus.MustNewConstMetric(c.age, prometheus.GaugeValue, age)
	ch <- prometheus.MustNewConstMetric(c.failed, prometheus.GaugeValue, 0)
}
func NewWallet() *Metrics {
	m := New()
	m.walletReserve = prometheus.NewCounterVec(prometheus.CounterOpts{Name: "wallet_reserve_calls_total", Help: "Number of reserve calls by result, including retries."}, []string{"result"})
	m.walletCredit = prometheus.NewCounterVec(prometheus.CounterOpts{Name: "wallet_credit_calls_total", Help: "Number of credit calls by result, including retries."}, []string{"result"})
	for _, v := range []string{"reserved", "insufficient_funds", "error"} {
		m.walletReserve.WithLabelValues(v)
	}
	for _, v := range []string{"success", "error"} {
		m.walletCredit.WithLabelValues(v)
	}
	m.registry.MustRegister(m.walletReserve, m.walletCredit)
	return m
}
func (m *Metrics) ObserveReserve(result string) {
	switch result {
	case "reserved", "insufficient_funds":
	default:
		result = "error"
	}
	m.walletReserve.WithLabelValues(result).Inc()
}
func (m *Metrics) ObserveCredit(success bool) {
	result := "error"
	if success {
		result = "success"
	}
	m.walletCredit.WithLabelValues(result).Inc()
}
