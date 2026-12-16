// Window-local animation. Only InstallProgress authorizes a change in retained ink.
#pragma once
#include "progress.h"
#include <array>

namespace ink {
inline double Ease(double x) {
    x = std::clamp(x, 0., 1.);
    return x * x * (3. - 2. * x);
}

// Sampling by lane and cycle makes repaints deterministic even when frames are skipped.
inline double Sample(std::uint32_t key) {
    key ^= key >> 16;
    key *= 0x7feb352du;
    key ^= key >> 15;
    key *= 0x846ca68bu;
    key ^= key >> 16;
    return key / 4294967296.;
}

struct Drop {
    double x = 0, y = 0, along = 0, across = 0, angle = 0;
};

constexpr std::size_t kAttackLanes = 11;

struct Scene {
    double stain = 0, shade = 0, time = 0, reaction = 0;
    int pose = 0;
    std::array<Drop, kAttackLanes + 5> drops{};
};

// One attack arcs in, flattens, then either bounces off or merges with the tile.
inline Drop Flight(double phase, double side, double height, double bow, double radius, bool sticks) {
    const double inbound = std::min(1., phase / .49);
    const double rebound = std::clamp((phase - .54) / .38, 0., 1.);
    const double retreat = 1. - (1. - rebound) * (1. - rebound);
    const double contact = Ease((phase - .43) / .06) * (1. - Ease((phase - .50) / .10));
    const double travel = 1. - inbound * inbound + (sticks ? 0. : retreat);
    const double reach = sticks ? 29. * Ease((phase - .48) / .22) : 0.;
    const double x = 61. + .36 * radius + 141. * travel - reach;
    const double y = height + bow * (std::sin(inbound * 3.14159265) - 1.65 * rebound);
    const double speed = phase < .49 ? inbound : 1. - rebound;
    const double stretch = 1. + .73 * speed * (1. - contact) - .46 * contact
        + .06 * std::sin(phase * 37.) * (1. - contact);
    const double scale = sticks ? 1. - Ease((phase - .54) / .14) : 1.;
    return {side * x, y, radius * stretch * scale, radius * scale / stretch,
            side * (bow * .55 + 9. * std::sin(phase * 6.28))};
}

constexpr std::uint64_t revealMs = 720;

inline Scene At(const InstallProgress& progress, std::uint64_t elapsed, std::uint64_t now, std::uint32_t seed) {
    Scene scene;
    // Match the welcome tile at the first paint. Uncover the light whale before the first attack.
    const double reveal = Ease(static_cast<double>(elapsed) / revealMs);
    const double level = progress.value / 100.;
    const double finish = progress.succeeded ? Ease((now - progress.animationStarted) / 600.) : 0.;
    const double escape = progress.failed ? Ease((now - progress.animationStarted) / 880.) : 0.;
    const double live = 1. - std::max(finish, escape);
    const double arrived = Ease((static_cast<double>(elapsed) - revealMs) / 420.);
    const double pressure = Ease((level - .17) / .83) * arrived;
    scene.stain = (1. - reveal * (1. - .83 * pressure)) * live + finish;
    scene.shade = (.08 * Ease((level - .14) / .21) + .13 * Ease((level - .37) / .29)
        + .15 * Ease((level - .64) / .34)) * arrived * live + finish;
    if (live == 0. || elapsed <= revealMs) return scene;

    // Integrate the falling speed as well as damping the excursion. The final velocity is zero.
    const double endTime = progress.failed || progress.succeeded ? static_cast<double>(now - progress.animationStarted) : 0.;
    const double u = endTime / (progress.failed ? 880. : 600.);
    const double seconds = std::max(0., elapsed - revealMs - endTime * u * u * (1. - .5 * u)) / 1000.;
    scene.time = seconds + 15. * Sample(seed);
    const double cycle = seconds / (2.56 + .52 * Sample(seed + 11));
    const double phase = cycle - std::floor(cycle);
    // The four gestures meet at a shared neutral pose. The tail follows the body into rest.
    const double beat = std::fmod(2. * cycle, 4.);
    const double swing = std::sin(3.14159265 * (beat - std::floor(beat)));
    const double amplitude = (.71 + .29 * pressure) * live * swing * swing;
    scene.pose = 36 * static_cast<int>(beat) + static_cast<int>(std::lround(35. * amplitude));
    scene.reaction = 1.8 * std::sin(phase * 6.283) * live + 5. * std::sin(escape * 6.28318530718);
    const double count = 1. + Ease(level / .12) + (kAttackLanes - 2) * pressure;
    for (std::size_t i = 0; i < kAttackLanes; ++i) {
        const double weight = Ease(count - i);
        if (weight == 0.) break;
        const auto lane = seed + 7919u * static_cast<unsigned>(i);
        const double turn = i == 0 ? cycle : seconds / (1.38 + .91 * Sample(lane)) + Sample(lane + 1);
        const auto key = lane + 137u * static_cast<unsigned>(turn);
        const double step = turn - std::floor(turn);
        const double side = i == 0 || (i > 1 && Sample(key + 2) < .5) ? -1. : 1.;
        const double radius = (i == 0 ? 11. : 4. + 7. * Sample(key + 3)) * weight;
        const bool sticks = i > 1 && Sample(key + 4) < .72;
        auto drop = Flight(step, side, 80. * Sample(key + 5) - 40., 45. * Sample(key + 6) - 22., radius, sticks);
        const double kick = Ease((step - .445) / .055) * (1. - Ease((step - .50) / .105));
        scene.reaction -= side * kick * radius * .29 * live;
        drop.x = drop.x * (1. - finish) + side * 171. * escape;
        drop.y *= 1. - finish;
        drop.along *= live;
        drop.across *= live;
        scene.drops[i] = drop;
    }
    if (escape > 0.) {
        // A last tail kick scatters beads from the rim, even if the last attack is off-screen.
        for (unsigned i = 0; i < 5; ++i) {
            const double side = (i % 2 == 0 ? 1. : -1.);
            const double kick = Sample(seed + i + 398);
            const double size = (4. + 6. * kick) * std::sin(escape * 3.14159265);
            scene.drops[kAttackLanes + i] = {side * (48. + (84. + 115. * kick) * escape),
                70. * (kick - .5) - 26. * std::sin(3.14159265 * escape), size * 1.47, size * .68, side * (escape - .5) * 65.};
        }
    }
    return scene;
}
}  // namespace ink
