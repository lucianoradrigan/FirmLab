import time
import statistics

def benchmark(call, warmup=20, runs=200):
    if warmup < 0 or runs < 2:
        raise ValueError('invalid run count')
    for _ in range(warmup):
        call()
    times = []
    for _ in range(runs):
        start = time.perf_counter_ns()
        call()  # must include completion if asynchronous
        times.append((time.perf_counter_ns()-start)/1e6)
    sorted_times = sorted(times)
    import math
    p95 = sorted_times[math.ceil(.95*runs)-1]
    return dict(n=runs, median_ms=statistics.median(times),
                p95_ms=p95, max_ms=max(times))

if __name__ == '__main__':
    # Synthetic CPU workload, not model inference.
    print(benchmark(lambda: sum(i*i for i in range(1000))))
