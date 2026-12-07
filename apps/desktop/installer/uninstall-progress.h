// Uninstallation has no measurable work units; the bar eases toward a bounded estimate and only the finished section reaches 100.
#pragma once
#include <algorithm>
#include <cmath>
#include <cstdint>

struct UninstallProgress {
    double value = 0;
    double target = 0;
    double from = 0;
    std::uint64_t started;
    std::uint64_t animationStarted;
    bool succeeded = false;

    explicit UninstallProgress(std::uint64_t now) : started(now), animationStarted(now) {}

    void Tick(std::uint64_t now) {
        const double duration = succeeded ? 600.0 : 250.0;
        const double fraction = std::min(1.0, static_cast<double>(now - animationStarted) / duration);
        value = from + (target - from) * fraction;
    }

    void Advance(std::uint64_t now) {
        Tick(now);
        if (succeeded) return;
        const double estimate = 92.0 * (1 - std::exp(-static_cast<double>(now - started) / 4000.0));
        if (estimate > target) {
            from = value;
            target = estimate;
            animationStarted = now;
        }
    }

    // Only the completed uninstall section may authorize 100%.
    void Complete(std::uint64_t now) {
        if (succeeded) return;
        Tick(now);
        succeeded = true;
        from = value;
        target = 100;
        animationStarted = now;
    }
};
