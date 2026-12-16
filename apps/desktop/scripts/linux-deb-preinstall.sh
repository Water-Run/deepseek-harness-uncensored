#!/bin/sh
# dpkg retains existing directory modes on upgrade. Repair only directories in
# the old package inventory before dpkg replaces the files beneath them.
set -eu
case "$1" in
    upgrade|install) [ -n "${2:-}" ] || exit 0 ;;
    *) exit 0 ;;
esac
dpkg --compare-versions "$2" le 2026.1215.4 || exit 0

# perl-base and dpkg are essential packages, available before dependencies are configured.
exec /usr/bin/perl -MCwd=abs_path -e '
    use strict;
    use warnings;
    my $root = "/opt/DeepSeek Harness Uncensored";
    my %override;
    open my $overrides, "-|", "dpkg-statoverride", "--list" or die $!;
    while (<$overrides>) {
        chomp;
        my (undef, undef, undef, $path) = split / /, $_, 4;
        $override{$path} = 1;
    }
    close $overrides or $? == 256 or die "Cannot read dpkg overrides\n";
    open my $files, "-|", "dpkg-query", "-L", "deepseek-harness-uncensored" or die $!;
    while (<$files>) {
        chomp;
        next unless $_ eq $root || index($_, "$root/") == 0;
        next if $override{$_};
        my @info = lstat($_);
        next unless @info && -d _ && $info[4] == 0 && ($info[2] & 07777) == 0700;
        next unless (abs_path($_) // "") eq $_;
        chmod 0755, $_ or die "Cannot restore directory access for $_: $!\n";
    }
    close $files or die "Cannot read installed DSHU inventory\n";
'
