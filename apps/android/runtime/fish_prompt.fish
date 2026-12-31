# Fish loads this vendor snippet in every interactive shell: terminal windows, the side panel and tmux.
# The user's own configuration is read later and wins.
status is-interactive; or exit
set -g fish_greeting

if not test -e "$HOME/.config/fish/functions/fish_prompt.fish"
    function fish_prompt
        set -l previous $status
        set_color blue
        printf '%s' (prompt_pwd)
        set_color normal
        if test "$previous" != 0
            set_color red
            printf ' [%d]' $previous
            set_color normal
        end
        printf ' ❯ '
    end
end
