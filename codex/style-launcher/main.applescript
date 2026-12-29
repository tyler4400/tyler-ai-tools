on run
	set homePath to POSIX path of (path to home folder)
	set nodeCandidates to {"/Applications/ChatGPT.app/Contents/Resources/node", "/Applications/ChatGPT.app/Contents/Resources/cua_node/bin/node", "/opt/homebrew/bin/node", "/usr/local/bin/node"}
	try
		set nodePath to ""
		repeat with candidate in nodeCandidates
			try
				do shell script "test -x " & quoted form of (candidate as text)
				set nodePath to candidate as text
				exit repeat
			end try
		end repeat
		if nodePath is "" then
			try
				set nvmNode to do shell script "ls -1 " & quoted form of (homePath & ".nvm/versions/node") & " 2>/dev/null | sort -V | tail -n 1"
				if nvmNode is not "" then
					set candidate to homePath & ".nvm/versions/node/" & nvmNode & "/bin/node"
					do shell script "test -x " & quoted form of candidate
					set nodePath to candidate
				end if
			end try
		end if
		if nodePath is "" then error "找不到可用的 Node.js 运行时，请检查 Codex 和 Theme Switcher 安装。"
		set helperPath to POSIX path of (path to resource "launcher.cjs")
		do shell script quoted form of nodePath & " " & quoted form of helperPath
	on error errorMessage number errorNumber
		display dialog "启动或恢复样式未完成。

" & errorMessage with title "Codex 样式启动器" buttons {"知道了"} default button "知道了" with icon caution
	end try
end run
