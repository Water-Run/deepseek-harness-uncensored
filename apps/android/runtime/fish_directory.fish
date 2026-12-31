# Only the app's own terminal windows source this. No command text is sent in the directory report.
function __dshu_directory --on-event fish_prompt
    printf '\e]2;dshu-directory:%s\a' (string escape --style=url -- "$PWD")
end
