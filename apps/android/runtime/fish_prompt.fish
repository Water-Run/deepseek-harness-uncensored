# Only installed in interactive DSHU windows. No command text is sent in the directory report.
function __dshu_directory --on-event fish_prompt
    printf '\e]2;dshu-directory:%s\a' (string escape --style=url -- "$PWD")
end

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
set -g fish_greeting
