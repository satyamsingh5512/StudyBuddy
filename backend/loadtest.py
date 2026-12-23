#!/usr/bin/env python3
"""Minimal HTTP load tester (stdlib only). Each worker keeps one HTTPS connection alive.

Usage: loadtest.py <path> <concurrency> <duration_s>
Prints one JSON line with throughput and latency percentiles.
"""
import http.client
import json
import ssl
import sys
import threading
import time

HOST = "studybuddy-go-backend.onrender.com"


def worker(path, deadline, results, lock):
    ok = err = 0
    lats = []
    ctx = ssl.create_default_context()
    conn = http.client.HTTPSConnection(HOST, timeout=30, context=ctx)
    status_counts = {}
    while time.perf_counter() < deadline:
        t0 = time.perf_counter()
        try:
            conn.request("GET", path, headers={"Accept": "application/json"})
            r = conn.getresponse()
            r.read()
            dt = time.perf_counter() - t0
            status_counts[r.status] = status_counts.get(r.status, 0) + 1
            if r.status == 200:
                ok += 1
                lats.append(dt)
            else:
                err += 1
        except Exception:
            err += 1
            status_counts["exc"] = status_counts.get("exc", 0) + 1
            conn.close()
            conn = http.client.HTTPSConnection(HOST, timeout=30, context=ctx)
    conn.close()
    with lock:
        results.append((ok, err, lats, status_counts))


def main():
    path, conc, dur = sys.argv[1], int(sys.argv[2]), float(sys.argv[3])
    results, lock = [], threading.Lock()
    start = time.perf_counter()
    deadline = start + dur
    threads = [threading.Thread(target=worker, args=(path, deadline, results, lock)) for _ in range(conc)]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    elapsed = time.perf_counter() - start
    ok = sum(r[0] for r in results)
    err = sum(r[1] for r in results)
    lats = sorted(x for r in results for x in r[2])
    codes = {}
    for r in results:
        for k, v in r[3].items():
            codes[str(k)] = codes.get(str(k), 0) + v

    def pct(p):
        return round(lats[min(len(lats) - 1, int(len(lats) * p))] * 1000, 1) if lats else None

    print(json.dumps({
        "path": path, "concurrency": conc, "duration_s": round(elapsed, 1),
        "ok": ok, "errors": err, "rps": round(ok / elapsed, 1),
        "p50_ms": pct(0.50), "p95_ms": pct(0.95), "p99_ms": pct(0.99),
        "status": codes,
    }))


if __name__ == "__main__":
    main()
