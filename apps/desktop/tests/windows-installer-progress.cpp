// Deterministic user-visible progress scenarios; no wall-clock sleeps or file operations.
#include "../installer/ink.h"
#include "../installer/extract-progress.h"
#include <cassert>
#include <cstring>

int main() {
    // Progress tokens can cross pipe reads; filenames and stale redraws cannot inflate them.
    const char* stream = "  0%\b\b\b  4%\r 50% 14 - filename99%\r 9%\r 101%\r 100%";
    for (std::size_t block : {1U, 2U, 7U, 128U}) {
        ExtractionProgress parsed;
        const auto length = std::strlen(stream);
        for (std::size_t offset = 0; offset < length; offset += block) {
            parsed.Read(stream + offset, std::min(block, length - offset));
        }
        assert(parsed.value == 100);
    }
    ExtractionProgress invalid;
    const char* noise = "file 99%\r1234%\r101%\r%";
    invalid.Read(noise, std::strlen(noise));
    assert(invalid.value == 0);

    // Identical work fractions give the same result on fast and slow disks.
    for (std::uint64_t interval : {1000ULL, 10000ULL}) {
        InstallProgress progress(0);
        std::uint64_t now = 0;
        double previous = 0;
        for (int step = 0; step <= 10; ++step) {
            now += interval;
            progress.Advance(1, step / 10.0, now);
            progress.Tick(now + 250);
            assert(progress.value >= previous && progress.value < 100);
            previous = progress.value;
            if (step == 5) assert(progress.value == 48);
        }
        assert(progress.value == 94);
        progress.Advance(1, 0.2, now + 300);
        progress.Advance(0, 1, now + 400);
        assert(progress.stage == 1 && progress.value == 94);
        progress.Advance(2, 0, now + 450);
        progress.Advance(3, 0, now + 500);
        progress.Advance(4, 0, now + 600);
        progress.Advance(4, 0, now + 1000000);
        progress.Tick(now + 1000250);
        assert(progress.value < 100);
        assert(progress.CaptionStage() == 4);
    }

    // A stalled extractor does not creep toward completion merely because time passes.
    InstallProgress stalled(0);
    stalled.Advance(1, 0.5, 0);
    stalled.Advance(1, 0.5, 1000000);
    assert(stalled.value == 48);
    assert(!stalled.succeeded);

    const auto held = ink::At(stalled, 5000, 1000000, 31);
    const auto later = ink::At(stalled, 145455, 1145455, 31);
    assert(stalled.Frame(288) == 137 && held.shade == later.shade && held.stain == later.stain);
    assert(held.drops[0].x != later.drops[0].x && held.pose != later.pose);
    const auto before = ink::Flight(.38, -1, 0, 12, 10, false);
    const auto hit = ink::Flight(.49, -1, 0, 12, 10, false);
    const auto rebound = ink::Flight(.76, -1, 0, 12, 10, false);
    assert(before.along > before.across && hit.along < hit.across);
    assert(std::abs(before.along * before.across - hit.along * hit.across) < 1e-8);
    assert(rebound.x < hit.x && ink::Flight(.76, -1, 0, 12, 10, true).along == 0);
    InstallProgress start(0);
    double lastStain = 1.;
    for (std::uint64_t ms = 0; ms <= ink::revealMs; ms += 10) {
        const auto reveal = ink::At(start, ms, ms, 47);
        assert(reveal.pose == 0 && reveal.drops[0].along == 0 && reveal.shade == 0.);
        assert(reveal.stain <= lastStain && (ms != 0 || reveal.stain == 1.));
        lastStain = reveal.stain;
        if (ms == ink::revealMs / 2) assert(std::abs(lastStain - .5) < 1e-6);
    }
    assert(lastStain == 0. && start.value == 0);
    const auto dry = ink::At(start, 1700, 1700, 47);
    assert(dry.drops[0].along > 0 && dry.drops[1].along == 0 && dry.stain == 0);
    assert(dry.drops[0].y != ink::At(start, 1700, 1700, 61).drops[0].y);
    for (int level : {0, 14, 58, 96, 99}) {
        InstallProgress failed(0);
        failed.value = failed.from = failed.target = level;
        const auto active = ink::At(failed, 102000, 102000, 47);
        assert(active.stain < 1. && active.shade < .5 && failed.Frame(288) < 287);
        if (level >= 96) assert(active.drops[ink::kAttackLanes - 1].along > 0 || active.drops[7].along > 0);
        failed.Fail(102000);
        failed.Advance(4, 1., 102400);
        const auto escaping = ink::At(failed, 102400, 102400, 47);
        assert(escaping.drops.back().along > 0 && escaping.stain <= active.stain);
        failed.Fail(102520);
        failed.Complete(102600);
        const auto safe = ink::At(failed, 103000, 103000, 47);
        assert(!failed.succeeded && failed.value == level);
        assert(safe.stain == 0. && safe.shade == 0. && safe.pose == 0. && safe.drops[0].along == 0.);
    }

    // Every gesture reaches the neutral pose before the success page replaces the progress window.
    for (std::uint64_t at = 0; at < 8800; at += 67) {
        InstallProgress closing(0);
        closing.value = closing.from = closing.target = 91;
        const auto prior = ink::At(closing, at, at, 42);
        closing.Complete(at);
        assert(prior.pose == ink::At(closing, at, at, 42).pose);
        const auto tail = ink::At(closing, at + 584, at + 584, 42);
        assert(tail.pose % 36 == 0 && std::abs(tail.reaction) < .1);
    }

    // Replay the recording's short cleanup and also a worker finishing between UI ticks.
    for (std::uint64_t cleanup : {0ULL, 2200ULL}) {
        InstallProgress progress(0);
        progress.Advance(1, 0.5, 25000);
        progress.Advance(1, 1, 53000);
        progress.Advance(2, 0, 53100);
        progress.Advance(3, 0, 53250);
        progress.Advance(4, 0, 53500);
        const auto done = 53500 + cleanup;
        progress.Complete(done);
        double previous = progress.value;
        for (std::uint64_t elapsed = 0; elapsed < 600; elapsed += 16) {
            progress.Advance(4, 1, done + elapsed);
            assert(progress.value >= previous && progress.value < 100);
            previous = progress.value;
        }
        progress.Tick(done + 600);
        assert(progress.value == 100);
        progress.Fail(done + 610);
        const auto finalPose = ink::At(progress, done + 620, done + 620, 39);
        assert(progress.Frame(288) == 287 && finalPose.shade == 1. && finalPose.stain == 1.);
        assert(finalPose.pose == 0 && finalPose.drops[0].along == 0);
        progress.Complete(done + 1000);
        assert(progress.value == 100);
    }
}
