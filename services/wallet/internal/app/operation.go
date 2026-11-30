package app

import "time"

type Operation struct {
	ID        string
	Type      string
	Amount    int64
	CreatedAt time.Time
}
