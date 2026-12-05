# 上游内核 0.2.3-alpha.3 全量提交清单（alpha.2 → alpha.3）

范围：`4b399c39a6`（dsh-v0.2.3-alpha.2 tag）→ `841f76d3c5`（dsh-v0.2.3-alpha.3 合并）。
共 934 条非合并提交，按提交 scope 分组；`hash|日期|标题`，日期为作者日期。
带 `!` 的破坏性变更共 7 条，已在主表标注。

说明：hash 属上游仓库 `deepseek-ai/deepseek-harness`。本仓库 2026-12-05 压缩历史后，这些提交不再是 HEAD 的祖先，但 tag `upstream-alpha.3` 与 `dsh-v0.2.3-alpha.2` 仍保留对象。
少数条目（应用菜单设置入口、macOS 安装包拆分、卸载残留清理、Office 技能目录收敛、MCP OAuth 授权链、UIA RuntimeId 与单键事件、Markdown 解析器修复）写在上游 alpha.2 窗口、上一版发行树缺失，按「本版新出现」计入主表。

## 按 scope 分组（条数降序）

### im（189 条）

```text
f3d9d454b5|2026-11-24|test(im): cover reaction, drop, thread, and recovery branches and keep entry exports to types
7677a2161a|2026-11-24|chore(im): align experimental IM package versions with the 0.2.3-alpha.2 release
b66dcaf59a|2026-11-23|test(im): mount session projections for tool specs and satisfy lint rules
785652c0fc|2026-11-22|im: accept an explicit reply referrer on ImSendOptions; it replaces the quote's or thread's referrer on the target
5b410d2546|2026-11-22|im: add im/before-send rewrite waterfall, export key and operation helpers, drop the stop-button route
9b989161cd|2026-11-20|feat(im): include quote-from and quote-text attributes in im-message XML
e1c798cc33|2026-11-19|feat(im): surface inbound reactions as im/reaction events
f167347705|2026-11-18|docs(im): clarify key-only retryability after uncommitted reset advance in agent() JSDoc
5e9197b739|2026-11-18|fix(im): await serial and agents.open in ImSessionHost.agent() for require-await lint
762b599ecf|2026-11-18|docs(im): clarify retry semantics for retired SessionId vs uncommitted reset in agent() JSDoc
400aa0cd78|2026-11-18|docs(im): document ImSessions.agent() serialization and unavailable rejection semantics
6e5c162681|2026-11-18|fix(im): reject already-retired SessionId in agent() with unavailable
b445b7986b|2026-11-18|fix(im): serialize ImSessionHost.agent() by key and guard against retired/resetting generations
af3fb73cae|2026-11-18|test(im): merge duplicate concurrent reset and retry tests in sessions.spec.ts
9afd61d605|2026-11-18|docs(im): sync JSDoc contracts for reply/io quote fallback and deliver reset rejection
987ee266f5|2026-11-18|test(im): exercise real unadmitted delivery admission racing reset2
c482b85f88|2026-11-18|fix(im): throw unavailable when pending delivery retry is discarded by concurrent reset
c5e2d717db|2026-11-18|fix(im): omit evicted trigger quote in outputs and event.reply
a4d898d3a0|2026-11-18|test(im): pass referrer arg to inboundDraft in send.spec.ts
aef00ceb92|2026-11-18|fix(im): restore type-only Context import in index.ts
73ca4c616c|2026-11-18|test(im): test drainAnnouncements via direct bot.send() without sender waiters
5ac587cbfc|2026-11-18|test(im): race admit() on post-reset1 generation against concurrent reset2
cf62af1108|2026-11-18|docs(im): document same-chat stored quote validation contract
3879f801c3|2026-11-18|fix(im): replace Context.root send listener with plugin-scoped global listener and teardown onResult fallback
c6346badc3|2026-11-18|fix(im): reject unstored or expired quote keys with access error
b96b4c8443|2026-11-18|fix(im): drain outbound announcements before closing store on teardown
3278d6b8ef|2026-11-18|fix(im): drain un-receipted send and stream dispatches in ImSender.dispose
59228eb876|2026-11-18|fix(im): serialize session reset and admit by stable session key
39922e35cc|2026-11-18|fix(im): reject cross-bot and cross-chat quotes with access error
9a85c327af|2026-11-18|fix(im): keep send listener active until sender.dispose() drains in-flight sends
1cc5050f70|2026-11-18|fix(im): rebuild retired generations on start() and recheck inside deliver() write
9a4c3d2cbe|2026-11-18|docs(im): document target() source re-admission check and @throws access
5208e4897b|2026-11-18|fix(im): require whitespace or end-of-text after slash command name
e58905f8b6|2026-11-18|docs(im): document outbound source re-admission check in README
4cdaee4d5e|2026-11-18|fix(im): attribute un-receipted streams to their publishing session
40335a2e49|2026-11-18|docs(im): restore discard() JSDoc and document hasPendingReset() in ImSessionHost
6a0f190420|2026-11-18|fix(im): re-verify current config.sources admission in ImSender.target()
b0dcdc2edb|2026-11-18|fix(im): use null-prototype maps for file extension lookups in tools
a008fd19ca|2026-11-17|test(im): reuse bot.send() SendResult in own-message alias test
87a3f6e45e|2026-11-17|test(im): drop invalid status field from SendResult in own-message alias test
29dcc234e9|2026-11-17|test(im): pass ChatRef in own-message alias test
ff36403ba4|2026-11-17|fix(im): store SentPart.aliases on own outbound messages
0f6dd34c99|2026-11-17|fix(im): reject admit() when session has an uncommitted reset receipt
370d4df60f|2026-11-17|fix(im): drop tautological bot-key comparison in viewOf mention filter
49c5e81e15|2026-11-17|fix(im): keep uncommitted reset receipts across retention pruning
b4e4b4345b|2026-11-17|fix(im): isolate failing reset replays in ImSessionHost.recover()
f505e96138|2026-11-17|test(im): pause save(next) to genuinely exercise recover/reset concurrency
65d2a1408f|2026-11-17|perf(im): batch retention pruning in ImSessionHost.recover()
3da7ae4b08|2026-11-17|test(im): await concurrent bind() in reset recovery serialization test
cde26ba59c|2026-11-17|fix(im): replay uncommitted resets through reset() serial chain in recover()
bdf18d0b25|2026-11-17|fix(im): convert FS_TOO_LARGE in im_read_file to ImError('capacity')
9d4d0112f7|2026-11-17|fix(im): complete uncommitted reset receipts before admitting pending deliveries
eb2795af16|2026-11-17|fix(im): escape skipped media labels and reasons in transcript
602c56e599|2026-11-17|test(im): pass complete ImMessageEvent in dispatcher reset test
d4c3a9410f|2026-11-17|fix(im): convert FS_TOO_LARGE in im_send_file to ImError('capacity')
584a040b26|2026-11-17|perf(im): batch sweep deletions with deleteMany and clarify event retention in README
32496d00a6|2026-11-17|fix(im): report skipped media reasons in formatted transcript
c554367e5a|2026-11-17|fix(im): resolve same-chat message alias for outbound quote id
4d1488bd85|2026-11-17|test(im): drop unnecessary as unknown cast in dispatcher.spec.ts
c437b553c2|2026-11-17|test(im): cover readPlatform fallback branches for 100% coverage
c0cf22e8f0|2026-11-17|fix(im): classify Bot read errors safely without assuming Bot.classify
324ca9b137|2026-11-17|fix(im): scope interaction message lookup by chat in ImOutputRegistry
3d3a73eb85|2026-11-17|fix(im): promote deliveredTo to ImSessions contract and document retention window
d366622d36|2026-11-17|fix(im): convert platform read failures in readMessage and members to ImError
f2f987940e|2026-11-17|test(im): fix TS types in cross-chat alias collision test
3dbaadd7b7|2026-11-17|docs(im): document ImMessage.aliases in IM subsystem reference
14e9ad0c25|2026-11-17|fix(im): scope intake quote/alias lookups by chat and document ImHistory.get
ce41259575|2026-11-17|fix(im): avoid re-delivering already-admitted messages after dispatcher reset
da7061cd57|2026-11-17|fix(im): index message aliases in ImStore for cross-id quote lookup
ba6431d099|2026-11-17|docs(im): remove stale 'button' value from draftOf @param via JSDoc
b570d41257|2026-11-17|chore(im): drop nonexistent snapshots/im include from tsconfig.host.json
a21b2ec44d|2026-11-17|docs(im): document ImSendOptions.thread default and sync Cordis catalog
bb16bab1ea|2026-11-17|docs(im): align ImSendInput.thread and ImSendFileInput.quote JSDoc
c1e7c2aa7b|2026-11-17|fix(im): narrow answered ImMessage cleanly in ImSender.grant
cfb7543945|2026-11-17|docs(im): align im_send.thread and im_send_file.quote descriptions with answered-thread default
4a6a9aa31b|2026-11-17|docs(im): record README translation pairing hashes
bd54194feb|2026-11-17|fix(im): keep explicit thread over quoted root and unify answered-thread grant check
8f57a87e9f|2026-11-17|im: place a publication in the thread its session answered in
aaf01350c0|2026-11-17|test(im): drop unused err parameter in makeStream helper
f639b85dc6|2026-11-17|fix(im): persist SentPart thread and referrer in ImIntake.announce
a48a0ef89e|2026-11-17|fix(im): settle recalled stream failures as failed and document partial stream receipts
edfbdc7eb6|2026-11-17|test(im): satisfy SentPart and ImMessageKey types in send.spec.ts
1ce7990ba1|2026-11-17|fix(im): settle stream failure with existing handle as partial with attribution
4af60c989a|2026-11-17|docs(im): document AbortSignal cancellation in admitMediaSource JSDoc
7469274648|2026-11-17|fix(im): forward AbortSignal to admitMediaSource DNS lookup
2fd47ff880|2026-11-17|fix(im): forward AbortSignal through media elementAt and expanded forward reads
6fef40d447|2026-11-17|fix(im): continue only the finished chat on more without re-pumping failing peers
5982f9c4a3|2026-11-16|refactor(im): drop unused ImToolName export
63b8b88dea|2026-11-16|docs(im): document implicit root thread forwarding for thread-confined sessions
ab8700b4f2|2026-11-16|fix(im): only swallow ImError('unavailable') in selfIdOf
f73fdc370b|2026-11-16|fix(im): track in-flight drain per chat in ImIntake.pump so slow chats do not block others
c5effee42d|2026-11-16|fix(im): narrow ImToolHost.bot return type to { readonly selfId?: string }
22748f2622|2026-11-16|docs(im): sync generated Cordis catalog for ImMediaStore allow predicate
ab4bda565f|2026-11-16|fix(im): deduplicate threadAllow/selfIdOf helpers, refine thread guidance, and cover oversized extension
215436581a|2026-11-16|fix(im): forward root thread id when confined session quotes root and document messageInThreads
5fa67ccca3|2026-11-16|fix(im): promote prefetched platform-read records to pending on inbound arrival
4b0da60241|2026-11-16|fix(im): enforce binding.thread on media reads, bound staged filenames, filter selfId mentions, and fix JSDoc
310545f176|2026-11-16|fix(im): support thread allow predicate in ImMediaStore and share messageInThreads
24af6cb4cb|2026-11-16|test(im): reach 100% branch coverage on send, intake, and tools
0344e46164|2026-11-16|test(im): fix ImMessageDraft and fakeAgent types in intake and tools specs
416b0a7064|2026-11-16|fix(im): narrow quote element type in ImIntake.announce
6bffc93618|2026-11-16|fix(im): enforce binding.thread on reads, key receipts by agent session, and bound tiny maxReadBytes
1876d54a7e|2026-11-16|fix(im): preserve thread and referrer on announced own messages
355a818aa4|2026-11-16|fix(im): enforce ImBinding.thread on outbound send and stream grants
eb70739002|2026-11-16|fix(im): remove unreachable NO_OUTPUT branch in ImOutputRegistry.begin
bca637496d|2026-11-16|fix(im): attach rejection handler before readWithin early abort
e0f6bde152|2026-11-16|docs(im): document ImError.permanent for export-jsdoc check
e70bab80d0|2026-11-16|docs(im): add @param signal JSDoc and sync generated Cordis catalog
008cc4a40b|2026-11-16|test(im): add required self field in format line-style test
86bcd8826f|2026-11-16|chore(im): repair pnpm-lock.yaml after merge
0684f5a237|2026-11-16|fix(im): skip missing-renderer warning for output none and escape line-style names
5b60d1b6fb|2026-11-16|fix(im): bound tool-side platform reads by platformTimeoutMs and signal
708295bc37|2026-11-16|fix(im): abort open streams on sender dispose
466e87e3f9|2026-11-16|docs(im): update translation pairing record for README.md
982621b197|2026-11-16|docs(im): document explicit thread anchor resolution and chat ownership check
81c67203e4|2026-11-16|fix(im): await stream settlements on dispose, keep transient capacity pending, and bound platform reads
6f71f5a2ec|2026-11-13|fix(im): sync manifest versions to 0.2.2-rc.3 and cover remaining branches
7d7c2c48a3|2026-11-13|fix(im): close startup/shutdown races, reserve receipt capacity atomically, and reuse thread referrers
735dd8a232|2026-11-13|docs(im): document command receipts, adapter ordering, and catalogs
55d6251c94|2026-11-13|im: harden command receipts, startup receive ordering, and reset persistence
4e146940d9|2026-11-13|docs(im): update READMEs, subsystem docs, and generated catalogs
f06a6be868|2026-11-13|im: hold recovery until composition settles and make resets idempotent
df0c917276|2026-11-12|im: tests: drop a template literal the delivery case did not need
41572219ea|2026-11-12|im: keep the ImService JSDoc on the class
296ba4711a|2026-11-12|docs(im): bring the Chinese README along and re-record the pairings
1d99725c37|2026-11-12|im: pin the delivery reserve against a real intent, and widen it
8271bc38ff|2026-11-12|im: dispatch nothing until the composition has settled
0e05551bd1|2026-11-12|im: stop paging a member roster after ten pages
e64ee9e759|2026-11-12|im: keep the deadline timers lint-clean
eff30b31a9|2026-11-12|im: admit a satori: source only under the receiving bot, and judge embedded IPv4
c2fcd7e3f4|2026-11-12|im: tests: let the recorded fetch init carry undefined options
4739096f28|2026-11-12|im: number the media of an expanded forward where the transcript shows them
5477c1bb47|2026-11-12|im: bound a platform read so a stuck request cannot hold a chat open
4e1b821fcb|2026-11-12|im: reject a frame that arrives after the intake stopped
0e0bd71085|2026-11-12|im: confine an inbound media fetch to the admitted URL and bound it
653a8707f7|2026-11-12|im: refuse a media host whose lookup fails or outlives the deadline
68bf5fc2fa|2026-11-12|im: give the tool tests the member limit the config now requires
fd9c445169|2026-11-12|im: mention people by the id a chat lists, and render every registered element
ae805dc70d|2026-11-11|im: cover the resolver the media policy uses by default
214970671a|2026-11-11|im: cover the frames a shutdown drops and the chats a platform read may reach
0e7e390882|2026-11-11|im: keep a confirmed publication when its own message cannot be stored
b3a1b1741f|2026-11-11|im: check the chat an interaction belongs to against its rule
a45a95fa53|2026-11-11|im: keep one chat's reads in arrival order and drain them before closing
5b8c53f66b|2026-11-11|im: recover stored messages once the routing plugins are mounted
639cb61c5e|2026-11-11|im: refuse the media sources a received message may not fetch
fd06a18f41|2026-11-10|im: wait for the stored own message in a receipt
3913f5557c|2026-11-10|im: keep the intake reads out of the store chain
800e71aefb|2026-11-10|im: bound the publication this host stores
7f92db4d0a|2026-11-10|im: release the stores a failed load opened
2792c70268|2026-11-10|im: refuse an interaction whose admitting source is gone
ca358e791d|2026-11-10|docs(im): record the read limitations and the real resource rule
9bd2e0ee7e|2026-11-10|im: keep staged media paths per chat
9b1f681be4|2026-11-10|im: escape the transcript body
3efad4780b|2026-11-10|im: settle a delivery that can never fit instead of retrying it
5c623458bb|2026-11-10|im: keep a reset inside one serial operation
6851493f9c|2026-11-10|im: publish a local file by its path
ec116b3e39|2026-11-06|im: keep the interaction handlers synchronous
21434c612d|2026-11-06|im: pin the model-visible tool surface
f851b9cd26|2026-11-06|im: refuse outbound resources the host would have to fetch
551450a7b7|2026-11-06|im: drop the unused outbound text limit
445b921270|2026-11-05|im: route checkbox toggles as interaction/check
3dc8bd50f7|2026-11-05|refactor(im): keep plugin entries to their loader exports
6ecf5519d4|2026-11-05|docs(im): rebase the message source acknowledgement on master history
f9249f10c0|2026-11-05|fix(im): pin zod to the workspace version 4.6.6
e630c0e5e5|2026-11-05|refactor(im): drop the experimental prefix from the IM package names
572bb6bf6b|2026-11-05|docs(im): re-record bundle README translation pairing
5502668680|2026-11-05|chore(im): align package versions and published files with master
96c279895c|2026-11-05|im: a select names its channel instead of requiring an id
c7da6e86dd|2026-11-05|im: add form controls and the interaction/select event
084ac79773|2026-11-02|im: admit non-image media as verbatim file attachments
14ed475bc5|2026-11-02|fix(im): serve a forward's pictures through its container and expand nested forwards
47883a01dc|2026-11-02|fix(im): read the entries of a merged forward
12988f414b|2026-10-30|im: tell the model whether its reply text reaches the chat
12ea54eb78|2026-10-30|im: correct the public contracts, catalogs and metadata
0b02a3fe40|2026-10-30|im: acknowledge an oversized message and stop overtaking a failed one
cba2e710cb|2026-10-30|im: reserve a stream receipt before opening the stream
ce94284ba4|2026-10-30|im: keep background work and stored identity consistent
93ba65baa9|2026-10-30|im: recognize a card by the message, not by its placeholder text
7b0d61b4c1|2026-10-30|im: read a card instead of the placeholder that stands in for it
c9cf77d9ee|2026-10-29|im: keep a turn's material and its window inside its own conversation
202774002e|2026-10-29|im: embed pictures in the QQ markdown body, and stop stranding a stream
e3969283e5|2026-10-29|docs(im): keep the IM Agent Notes current with the shipped plugin set
3f3c12167d|2026-10-29|docs(im): record the IM decisions
a9cc207901|2026-10-29|docs(im): record the IM persistence changes
9e978dc5c6|2026-10-29|docs(im): regenerate the catalogs and page the IM subsystem
c45f24eb32|2026-10-29|build(im): wire the IM packages into the workspace and generators
c0202b9599|2026-10-29|feat(im): ship IM as an experimental bundle
3a1494970d|2026-10-29|feat(im): add the chat command plugin
63c35177bc|2026-10-29|feat(im): host IM intake, sessions and publication
```

### cua（58 条）

```text
042024d946|2026-11-25|fix(cua): drop the Windows administrator privileges warning
39bdf49ea9|2026-11-25|fix(cua): point the PTC recommendation to Settings → Agent presets
0443300f4c|2026-11-25|revert(cua): drop the PTC mode link to Settings
c878796e5e|2026-11-25|fix(cua): settle platform-refusal tests and the pending Windows lookup
949afbfe5c|2026-11-25|fix(cua): address review findings on permission notices and platform copy
9104db2aa8|2026-11-25|feat(cua): link PTC mode recommendation to Settings Agent presets
72257d2bb2|2026-11-25|fix(cua): unify helper-unavailable notice box and primary-ink warning titles
49b2d29be5|2026-11-25|feat(cua): overhaul Windows permission panel warnings and guidance
093abb685c|2026-11-25|fix(cua): simplify locked desktop setup message
7127aebd5d|2026-11-25|fix(cua): refine notice styling, permission errors, and supported platform copy
8892e8ed80|2026-11-24|fix(cua): polish computer-use UI copy and experimental notice
c30fa66dd1|2026-11-26|feat(cua): match application consent by permission attributes
7145636bbd|2026-11-25|fix(cua): preserve saved app details when reusing consent
4cba2b6679|2026-11-25|fix(cua): align Windows permission lists with macOS
f141903d1a|2026-11-24|test(cua): assert icon requests without unsafe mock returns
5ecfd7b347|2026-11-24|fix(cua): restore application icon interface
50eaf7e7f6|2026-11-24|fix(cua): reuse shared application approval presentation
b9e473cf62|2026-11-24|test(cua): cover saved identities and unreadable helper artifacts
8e8e90a5e5|2026-11-24|fix(cua): refresh saved app permissions before native metadata
ca84a558ec|2026-11-23|refactor(cua): remove session mode settings from the permission panel
73adae1bcf|2026-11-23|fix(cua): reserve the dropdown width while loading presets
29ac23b86c|2026-11-23|docs(cua): identify the permission locale namespace
7a9d1b7235|2026-11-23|fix(cua): localize preset names independently and distinguish roster failures
819f81e4a1|2026-11-23|test(cua): cover an unavailable deployment default
71556f540b|2026-11-23|fix(cua): read the deployment default from the preset roster
eb4d217011|2026-11-23|test(cua): cover unavailable presets and keyboard dismissal
ee1c8f5dc9|2026-11-23|feat(cua): choose the default session mode from a menu
afa0120e4b|2026-11-20|fix(cua): polish Chinese UI copy for 自动电脑操作
fcc3f10d89|2026-11-19|fix(cua): name Computer Use 自动电脑操作 in Chinese UI copy
943c2920db|2026-11-22|docs(cua): 将平台行为说明归到对应提供方
2758d26aba|2026-11-22|feat(cua): 展示 Windows 窗口的 UI Automation 变更通知
d0c15ee785|2026-11-22|docs(cua): keep shared show guidance scoped to app and window
71593137e9|2026-11-22|docs(cua): keep platform-specific show behavior in macOS guidance
c06c5d0900|2026-11-22|test(cua): sync the Windows provider prompt for showDiff
c6b08be4c1|2026-11-22|docs(cua): keep shared showDiff descriptions platform-neutral
d64954d4fb|2026-11-22|fix(cua): preserve exact UTF-8 row contents on replay
1d736c540d|2026-11-22|test(cua): cover nested insertion runs and menu disclosure resets
01d007491d|2026-11-22|feat(cua): share a position anchor across inserted branches
368f2457a5|2026-11-22|feat(cua): make numbered AX differences reconstruct the ordered tree
11cfadc64c|2026-11-22|test(cua): refresh scoped prompts and match rendered subcalls to the recording
73c3de812d|2026-11-22|fix(cua): retain visible focus in incomplete numbered reads
af616d2e67|2026-11-22|test(cua): replay held input and AX differences together
81583fc9dc|2026-11-22|fix(cua): preserve the nonempty list of request validators
886129bd78|2026-11-22|refactor(cua): narrow the public action discovery API
d2772b6ffe|2026-11-22|test(cua): record detailed actions in the native session replay
14677d27f7|2026-11-22|feat(cua): align application discovery and add app.launch (#8913)
961828671c|2026-11-20|test(cua): include the observed field value in the focus expectation
a97ec467fa|2026-11-20|fix(cua): keep focus-dependent selection metadata out of diff rows
ab05467e29|2026-11-20|fix(cua): match adjacent moves and separate focus from AX row changes
d0626683c3|2026-11-20|test(cua): assert the Windows error code and message independently
ceb0d163a6|2026-11-20|test(cua): verify compact changes through native reads and recorded sessions
e9c211ca2f|2026-11-20|feat(cua): reset numbered trees on full reads and expose focus separately
413843ff59|2026-11-20|feat(cua): render numbered AX changes and removed ID ranges
3ae60f4291|2026-11-19|test(cua): exercise late cancellation on the shared helper socket
f2a56f54aa|2026-11-19|test(cua): refresh the MCP profile reference for showDiff
edec931669|2026-11-19|fix(cua): discard interrupted AX observations and preserve Windows connections
a6b67424a6|2026-11-19|test(cua): record AX difference requests and native verification
e6b57d369f|2026-11-19|feat(cua): support opt-in macOS accessibility tree differences
```

### web（41 条）

```text
6bac0e3e41|2026-11-25|test(web): expect the Computer Use bundle's own platforms on unsupported Hosts
700edb5ced|2026-11-26|fix(web): space consecutive Markdown images with CSS only (#9188)
c27bd4bc01|2026-11-26|test(web): wait for the reloaded mention bubble before polling its chips
0ee1a83765|2026-11-26|test(web): load earlier history without scrolling to the control
78f4af9488|2026-11-26|test(web): wait for the ended Turn before expanding a subagent card
8753b08312|2026-11-26|test(web): open the unarchived Session only after its row stops refusing to open
fe90bf2caf|2026-11-26|test(web): wait for the dock probe to settle before pressing the panel toggle
2ec45edd31|2026-11-26|test(web): open Settings only after the first Session list lands
958d724be8|2026-11-26|test(web): wait for the local changes reread after a write instead of a one-second poll
7d09685b68|2026-11-26|test(web): seek the Session panel motion on its own timeline instead of counting frames
5e78665cae|2026-11-26|test(web): measure fold gaps from painted and reserved row boxes
4444eea735|2026-11-26|test(web): wait for the docked hosts to rest before the chorded tab drag
4af7306acc|2026-11-26|test(web): wait for the editable main composer before typing /side
3c428b0a5f|2026-11-26|test(web): settle the command scrollport before releasing a drag selection
abbbf099ba|2026-11-26|test(web): aim the session drag drop at a row center instead of a fixed point
d4fa52d7b8|2026-11-25|test(web): poll the panel offset after the wheel instead of racing scrollend
55692642ad|2026-11-25|fix(web): align subagent composer actions with main sessions (#9055)
09a85dbac5|2026-11-17|feat(web): optional side conversations in the right Sidebar
8d867d8020|2026-11-16|fix(web): keep hard breaks and narrow columns in Markdown image rows
cd1cc61042|2026-11-16|fix(web): space consecutive Markdown images like paragraphs
18bc130853|2026-11-24|revert(web): restore full URLs for pull and merge request links (#8423)
37ab5fda39|2026-11-24|fix(web): keep the actions-row gap between folded question replies
926f719b8a|2026-11-24|fix(web): key the folded question reply gap without :has()
e258b8cc83|2026-11-24|fix(web): give message bubbles below process rows the block gap
3f7967bf71|2026-11-20|test(web): register fullscreen regression in host compiler
a4fada83d2|2026-11-24|fix(web): highlight a sidebar row only for a menu that row opened
28eff4efd0|2026-11-23|feat(web): select models for continuable subagents
42f1bc67de|2026-11-24|test(web): prove header Copy Session ID withdraws on dispose
e7c8cd527c|2026-11-24|feat(web): offer Copy Session ID in the Session Header menu
5d6a742de7|2026-11-24|test(web): follow grouped settings in caption and narrow-width checks
bb7201ec2d|2026-11-23|test(web): add, test, and remove a custom MCP server on the Connectors tab
685d18e783|2026-11-23|test(web): isolate Windows inventory emulation from profile writes
13670bfbde|2026-11-23|test(web): verify the preset write through the Host settings service
bd202c98d4|2026-11-23|test(web): check the saved mode and observe the toggle after setup
abcf26c265|2026-11-22|test(web): record the additional AX read in the CUA program card
cb0427c41f|2026-10-20|fix(web): pass the optional listBundles argument explicitly
278ed6abd3|2026-10-19|fix(web): give the default trigger highlight to the first group in menu order
38c2472892|2026-10-19|fix(web): list installed bundles in the plugin @ menu
90ec88f48b|2026-10-19|feat(web): reference plugins from the @ menu
3d6972b49f|2026-10-19|test(web): tighten plugin row filter coverage
268a43c975|2026-10-19|feat(web): match plugin row filters in all declared languages
```

### schedule（35 条）

```text
616623c723|2026-11-24|test(schedule): reject oversized observations before queued delivery
d92749e685|2026-11-24|fix(schedule): bound encoded Source observations before delivery
7c5a6988ec|2026-11-24|refactor(schedule): omit unused timestamp from timer wakeups
d34e319bc3|2026-11-24|fix(schedule): allow Source submission during caller cleanup
8541997b28|2026-11-24|docs(schedule): include disposed callers in submission failures
8ccb8ad8f4|2026-11-18|test(schedule): close provider admission during queued callback shutdown
a8fa269e67|2026-11-18|test(schedule): align Source header with retired cwd tools
5491c35d28|2026-11-18|refactor(schedule): withdraw residual shared Controller test setup changes
d31033227b|2026-11-18|test(schedule): isolate time consumer shutdown from provider disposal
d1ea5ba784|2026-11-18|test(schedule): report bounded Controller recovery state on failure
ab36a8e0e1|2026-11-18|fix(schedule): capture producer-scoped submission services
1f482b5dbb|2026-11-18|docs(schedule): refresh configuration declaration references
42f4edcefd|2026-11-18|docs(schedule): correct source example types and refresh event references
d292a5abb3|2026-11-18|fix(schedule): type persisted source fixture events explicitly
5fab3c4a21|2026-11-18|fix(schedule): type direct source fixture observations explicitly
8a23d8ac22|2026-11-18|fix(schedule): keep source fixtures compatible with native type stripping
f310549029|2026-11-18|refactor(schedule): replace source connections with direct submission
e22e9acf63|2026-11-17|docs(schedule): refresh controller binding translation record
3dcdfaec92|2026-11-17|fix(schedule): await current controller binding before borrowing
59c4143952|2026-11-17|test(schedule): verify Source input file policy enforcement
446368841b|2026-11-17|test(schedule): type lifecycle report matchers
6e45438ad7|2026-11-17|test(schedule): verify recovery after controller withdrawal
d06e09a424|2026-11-17|fix(schedule): release inputs after settled receiver failures
003d9ef62c|2026-11-17|docs(schedule): remove redundant source observation anchor
9d501755a5|2026-11-17|fix(schedule): correct shutdown fixture types
b76454f96a|2026-11-17|fix(schedule): align Source fixtures and typed assertions
0a978e8572|2026-11-16|fix(schedule): preserve Source cleanup and supported exports
e5aacabfbf|2026-11-16|fix(schedule): type source lifecycle fixtures against public APIs
525334ff14|2026-11-16|fix(schedule): return a disposer from initialization effect
ba318bb95e|2026-11-13|fix(schedule): cover controller initialization and launch modes
0d59bbe55d|2026-11-13|fix(schedule): preserve source delivery during provider unload
5f476b5995|2026-11-13|refactor(schedule): unify receiver connections and time sources
af12b4f41a|2026-11-12|fix(schedule): drain only active session controller users
06acb60092|2026-11-12|test(schedule): cover source admission and clarify delivery limits
bc41919a4f|2026-11-11|refactor(schedule): own source classes in the existing package
```

### client（33 条）

```text
9d746af29f|2026-11-28|docs(client): record the decision on three immediately Client packages
6480899de0|2026-11-28|feat(client): load three Client packages as immediately dynamic plugins
23ad15c40a|2026-11-28|test(client): key bundle-test module tables by the /client specifiers
7c9145b285|2026-11-28|refactor(client): import three Client packages through /client
1018cdd66d|2026-11-28|refactor(client): augment ui-slots through /client
c42a704a75|2026-11-28|feat(client): expose the /client subpath of three Client packages
588f5a57d8|2026-11-27|feat(client): leave <request>/client to the module table at build time
d626538a9d|2026-11-27|feat(client): publish dependency stylesheet assets from dynamic bundles
6a4ee478d7|2026-11-27|perf(client): optimize PTC definition complexity for Chat and Trajectory  (#9387)
3174e692ab|2026-11-27|refactor(client): re-export platform libraries from the package root
92bec1f0bf|2026-11-27|refactor(client): move platform library sources under src/client
e857c1d84f|2026-11-26|fix(client): keep client code and tests compatible with React (#9333)
4abf91ec04|2026-11-26|perf(client): stop forcing layout when a Session mounts quotes and View tabs
28dfa06cca|2026-11-26|feat(client): load package-local chunk dependencies (#9286)
aff6333d8d|2026-11-26|test(client): escape generated CSS Modules class names in selector expectations
64ac8d1a5b|2026-11-25|fix(client): realm-independent JSON and shallowEqual checks, and owner-held cross-package styles (#9181)
7b4340ecd9|2026-11-25|fix(client): adopt document portal hooks and realm-independent DOM checks in business plugins (#9170)
e3544c62e1|2026-11-24|test(client): parse escaped CSS module selectors
86fa13e2d8|2026-11-24|docs(client): clarify when startup waits for Realm providers
f5d022c58e|2026-11-24|feat(client): run script-isolated package bundles in iframe Realms
7aaf9d042e|2026-11-24|fix(client): draw general settings dividers between registrations
4c3b508f94|2026-11-24|test(client): cover group ordering comparator
58fa61401d|2026-11-24|fix(client): hide empty groups exactly and refresh grouped expectations
016274e4af|2026-11-24|fix(client): keep group separators with latest general styles
38e5df82ea|2026-11-24|fix(client): place link opening before shortcuts
39b877a981|2026-11-24|fix(client): show update channel before current version
ae2f8f51f1|2026-11-24|fix(client): finalize chat order and sentence-case upload label
c4597118ee|2026-11-23|refactor(client): align chat preferences and recommendation order
a69c4efd26|2026-11-23|feat(client): group general settings and expose group slots
584fc960c2|2026-11-22|docs(client): keep anchor-derived panel insets linear
081affb313|2026-11-22|fix(client): keep composer stat panels anchored while the transcript streams
531616b37d|2026-11-20|fix(client): address review findings on per-source system updates
2ce48b180c|2026-11-20|feat(client): present incremental system messages by section
```

### cua-macos（32 条）

```text
3ae1e44e80|2026-11-27|fix(cua-macos): select applications that run from a code-signing copy (#9107)
170b9e5280|2026-11-26|fix(cua-macos): preserve unowned mouse holds during button chords
7461135850|2026-11-26|fix(cua-macos): allow overlapping system mouse button holds
9048c8a0a9|2026-11-22|fix(cua-macos): use the request deadline for window restoration
f1ce374d19|2026-11-22|fix(cua-macos): finish stage grouping when the app needs activation
3b15229a3b|2026-11-22|test(cua-macos): release auxiliary windows before testing ordinary stage groups
2f30f1f95d|2026-11-22|fix(cua-macos): observe stage transitions before declaring a focus interruption
c293df2a9b|2026-11-22|fix(cua-macos): recheck the original window before moving a stage pile
07a083b75d|2026-11-22|fix(cua-macos): prefer a stage pile containing only the selected app
728785f273|2026-11-22|fix(cua-macos): wait for the stage pile and its grouping animation
f34cef9cf2|2026-11-22|fix(cua-macos): resolve the system Stage Manager for show requests
35088108fe|2026-11-22|fix(cua-macos): add shelved windows to the active Stage Manager group
a0890dd5b8|2026-11-22|fix(cua-macos): recheck visibility before sending a reopen event
6029315116|2026-11-22|fix(cua-macos): reopen the running app when its last window closes
df92919ab2|2026-11-22|docs(cua-macos): move show upgrade guide to current version
cc4b05df8b|2026-11-22|fix(cua-macos): respect a focus change during handoff
dfe4bb373d|2026-11-22|refactor(cua-macos): scope window restoration state to one request
73bf0cd886|2026-11-22|fix(cua-macos): isolate focus restoration on the native worker
5c88698a45|2026-11-22|test(cua-macos): exercise temporary focus and allow background restoration to settle
eed0c0db8a|2026-11-22|fix(cua-macos): restore minimized windows and hand keyboard focus back
88e7550491|2026-11-22|fix(cua-macos): explain why background window restoration failed
82337e9b79|2026-11-22|fix(cua-macos): preserve keyboard focus on show
4882e296e2|2026-11-22|fix(cua-macos): describe combo box and stepper values
ed38ef6211|2026-11-22|fix(cua-macos): list only action names the dispatcher can resolve
b948ff5735|2026-11-22|refactor(cua-macos): use the same field names for AX schemas and binding
8defac984e|2026-11-22|feat(cua-macos): share setter definitions across discovery, schema and dispatch
f3dda44027|2026-11-22|fix(cua-macos): align listed setters with action parameter schemas
93d9767df5|2026-11-22|docs(cua-macos): show both action list signatures in model guidance
20d6551df6|2026-11-22|test(cua-macos): observe enablement changes on retained elements
0ef562ca20|2026-11-22|test(cua-macos): compare action disclosure with a live AX inventory
f933cad1aa|2026-11-22|feat(cua-macos): disclose element actions and live setter arguments
8755ddc143|2026-11-22|perf(cua-macos): decode only the selected window for action lookup
```

### forge（26 条）

```text
88cf8a40bf|2026-11-27|fix(forge): start a Shift run of commits at the one commit shown
fdd1be2a76|2026-11-26|test(forge): cover a listed worktree directory that another repository took over
af62652cec|2026-11-26|test(forge): expect Git's spelling of a listed worktree directory
1fffe9986d|2026-11-26|docs(forge): record the README pairs after the activity changes
25cda981b1|2026-11-26|feat(forge): open one commit's changes from its line in the review page activity
04a1fce565|2026-11-26|fix(forge): show activity comment text in the page's primary ink
9b4df76c66|2026-11-26|feat(forge): compare another branch with the Session's own HEAD by default
a69613bcb3|2026-11-26|feat(forge): show other branches by branch, in their worktrees, and keep the local changes row
0057f19a78|2026-11-25|test(forge): cover a detached HEAD's bases, a late related listing, and the head picker end to end
6ca566d943|2026-11-25|test(forge): give the review page's changes fixture the related checkouts read
047ce90c65|2026-11-25|feat(forge): show related Sessions' checkouts and other branches in the local changes view
f535813467|2026-11-25|feat(forge): stage, unstage, and restore files in the local changes view (#9166)
5b62e1f6cf|2026-11-24|fix(forge): align change request arrows and crosses with the top-left node
ae342316e9|2026-11-23|test(forge): read the review detail bar's height once the narrowed page has settled
3e41462bf7|2026-11-23|fix(forge): follow the client style rules for full-round corners and hover selectors
722f073cda|2026-11-23|docs(forge): add the upgrade guide for the review lists' repository host and sign-in command
b1163de5a1|2026-11-23|fix(forge): name the automatic merge one way in German and Portuguese
57add5ffc4|2026-11-23|docs(forge): move the viewer list rows upgrade guide to v0.2.3-alpha.2
ae3f20a8cc|2026-11-20|fix(forge): span the request-review line across its block on the Code review page
658aeed863|2026-11-20|feat(forge): keep the review detail's link actions visible, add the automatic merge, and draw a loading skeleton
e155ff1da6|2026-11-20|feat(forge): declare a change request's automatic merge
4f600dbef6|2026-11-19|feat(forge): show a change request's activity on the Code review page and add comments from it
21b35a3b38|2026-11-19|feat(forge): declare the activity read and the comment action of a change request
6e94624bc9|2026-11-19|feat(forge): list GitLab merge requests on the Code review page and redraw its list card
8c5ea0e638|2026-11-19|feat(forge): edit the hosts of the GitHub and GitLab providers on the Plugins page
e48e9096f4|2026-11-18|test(forge): offer a worktree from a linked checkout when the worktree service is mounted
```

### vendor（25 条）

```text
d26338f662|2026-11-28|release(vendor): cordis 4.2.0-alpha.2, cosmokit 1.10.0-alpha.2, element 0.3.1-alpha.2, fetch-file 1.0.4-alpha.2, group 1.2.0-alpha.2, hmr 1.2.0-alpha.2, http 1.6.1-alpha.2, im/adapter-lark 4.0.1-alpha.2, im/adapter-qq 4.0.1-alpha.2, im/core 5.0.1-alpha.2, im/element 4.0.1-alpha.2, im/markdown 4.0.1-alpha.2, include 1.2.0-alpha.2, loader 1.2.0-alpha.2, logger-console 1.2.0-alpha.2, schemastery 3.20.0-alpha.2, timer 1.3.0-alpha.2
e6e9b5dc87|2026-11-24|fix(vendor): drop the redundant nested tree list and document both vendor trees
f34ba82f3f|2026-11-24|fix(vendor): cover vendor/im in the remaining package discovery and docs
e34f7bb7ee|2026-11-24|docs(vendor): drop the former V references from the modification logs
56a26edd29|2026-11-24|refactor(vendor): move the IM packages under vendor/im and classify local modifications
ae2e42658a|2026-11-18|chore(vendor): align im-markdown metadata with Satori and drop Feishu codegen script
e5d073adb5|2026-11-17|docs(vendor): fix LarkApi.answer() class name in V113
2ff5b318e1|2026-11-16|test(vendor): import LarkReferrer type in Lark send spec
169db789bd|2026-11-16|fix(vendor): gate unknown-outcome retries on adapter idempotency and verify quoted thread anchors
52a198aee3|2026-11-13|fix(vendor): propagate internal route aborts, cancel token waits, and resolve Lark thread anchors
541cd3420f|2026-11-12|vendor: end a resource fetch at its deadline with the body included
6ca29c58d0|2026-11-11|vendor: publish the licence and readme the qq adapter lacked
fa911e674e|2026-11-11|vendor: classify the failures IM reports, and correct the adapter records
d1942e17a4|2026-11-10|vendor: bound a resource fetch by bytes
2761a3ed32|2026-11-10|vendor: keep the preset id out of the rescope
f3af51825a|2026-11-10|vendor: restore the upstream resource fetcher
50a1a2c53b|2026-11-06|vendor: correct the vendored Satori source list
dd863d868e|2026-11-06|vendor: publish the im-core testing entry
187c39a273|2026-10-30|vendor: commit the pinned Feishu API subset and check it offline
fbc6e74432|2026-10-29|docs(vendor): list the IM local modifications
290da46bd8|2026-10-29|feat(vendor): add the QQ adapter
caaebae29a|2026-10-29|feat(vendor): add the Feishu adapter
76ed955fff|2026-10-29|feat(vendor): add the IM core engine
aab268a5c6|2026-10-29|feat(vendor): replace satori-element with the typed element vocabulary
2e0ea2c172|2026-10-29|build(vendor): add the element, HTTP and fetch-file packages IM renders through
```

### vendor/im-core（21 条）

```text
bb4cc1701a|2026-11-18|test(vendor/im-core): use it.skipIf when built lib entrypoints are absent
98db9c4f05|2026-11-18|test(vendor/im-core): omit undefined config arg in ctx.plugin(runtime.Satori)
8f177c5cf5|2026-11-18|test(vendor/im-core): type Satori import cleanly in built-entrypoint test
0e46750c61|2026-11-18|test(vendor/im-core): pass config arg to ctx.plugin(Satori)
75fe13c780|2026-11-18|fix(vendor/im-core): share chunks across runtime and testing entrypoints
0ece98a2a1|2026-11-17|docs(vendor/im-core): align Scheduler.retry JSDoc with sawUnknown and StreamLimitError semantics
d5f5839fa3|2026-11-17|fix(vendor/im-core): preserve published:unknown across StreamLimitError and block plain-send fallback on open
b52f95fcd3|2026-11-17|fix(vendor/im-core): detach caller AbortSignal listener on stream settlement
867efde4c2|2026-11-17|refactor(vendor/im-core): remove unused target parameter from Bot.withRetry
5ad0b06e2e|2026-11-17|fix(vendor/im-core): require idempotentSend after any prior unknown attempt in Bot.withRetry
bbec2c5043|2026-11-17|fix(vendor/im-core): re-evaluate idempotentSend across Bot.withRetry attempts
fcd1cabe47|2026-11-17|docs(vendor/im-core): document confirmed recall clearing MessageStream.handle
b5177d6cea|2026-11-17|fix(vendor/im-core): invalidate createEditDriver published cache on edit failure
ab102eede0|2026-11-17|fix(vendor/im-core): clear stream handle on confirmed recall and mark StreamAbortError.recalled
ba10d1b5eb|2026-11-17|test(vendor/im-core): remove unsupported recall from EditDriverAdapter stub
e85373e6ec|2026-11-17|test(vendor/im-core): import EditDriverAdapter type in stream.spec.ts
83b3e7b7d8|2026-11-17|fix(vendor/im-core): include ResourceMeta in resourceCacheKey and inflight dedupe
36e0a5a6d0|2026-11-17|fix(vendor/im-core): preserve published:unknown across Bot.withRetry attempts
4b16368d43|2026-11-17|fix(vendor/im-core): guard initial stream open retries with published/idempotentSend
7fe26b4ef7|2026-11-17|fix(vendor/im-core): pass lifecycle AbortSignal in stream driver context options
cd6f1bc1d4|2026-11-16|fix(vendor/im-core): attach rejection handler to pending read when abortable sees already-aborted signal
```

### sdk（18 条）

```text
9382d70537|2026-11-24|refactor(sdk): bound the initialize startup wait with a generic startupWaitMs
2da97e9f3a|2026-11-24|fix(sdk): close the runtime when the MCP wait overflows and expect the SDK manager row
3e0f80c608|2026-11-24|test(sdk): refresh the mcp-manager snapshot for the document tool rename
2501b2c24b|2026-11-24|feat(sdk): let each client request the MCP startup wait in initialize
679d9214c2|2026-11-24|feat(sdk): hold initialize until MCP servers finish their first attempt
e998a2dbb7|2026-11-23|feat(sdk): mount the MCP manager in the SDK profile
ea1f4521e8|2026-11-23|test(sdk): record the agent preset registry row as an intended difference
f2a4386601|2026-11-23|test(sdk): carry a preset group's disabled state to its members
3d2dae07f0|2026-11-23|test(sdk): compare the order of the first request's sequences
4aff040ac3|2026-11-23|test(sdk): compare SDK rows outside the Desktop preset against Desktop host rows
20aa08ba0b|2026-11-23|test(sdk): drop the cordis_inspect parity exceptions that #8991 resolves
5f20c2f19d|2026-11-23|fix(sdk): let the Python advanced patch reuse the bundle's Cordis rows
0168b0f88d|2026-11-23|feat(sdk): expose cordis_inspect in the SDK profile
88074595f2|2026-11-20|test(sdk): match JSON-escaped paths and code-unit tool order in the parity observer
f30cc23eb2|2026-11-20|test(sdk): compare only the native SDK profile with the Desktop standard preset
76eeb1db2d|2026-11-19|test(sdk): drop parity exceptions resolved by the plan mode and dsh-doc fixes
f779da6d86|2026-11-19|test(sdk): compare the top-level Agent context with Team on
82f6ae2f02|2026-11-16|ci(sdk): compare SDK and Desktop model context beyond tool names
```

### docs（17 条）

```text
9a2a471137|2026-11-27|docs: regenerate the persistence catalog for the parentSession description
46b37ce64d|2026-11-26|docs: regenerate event graphs and CUA README pairing after rebase
3b2fbed8c6|2026-11-25|docs: regenerate the API and event catalogs
2143702108|2026-11-24|docs: regenerate the module graph for the SDK server's MCP manager dependency
e30b0919fd|2026-11-23|docs: place progress feedback in plugin UI practices
3497665b50|2026-11-19|docs: require progress bars for long-running plugin operations
a22f40f44c|2026-11-17|docs: refresh Schedule persistence catalog source locations
bf73c1a8d7|2026-11-13|docs: move the listBundles upgrade guide to v0.2.2-rc.3
376f49ae59|2026-11-12|docs: regenerate the catalog surface im_members and MembersPage added
31012c208c|2026-11-12|docs: list im_members in the tool catalog and its guarantee test
c1ca9fafc3|2026-11-12|docs: log the vendored send signature and pair the media note
af5ce74646|2026-11-05|docs: move the listBundles upgrade guide to the current release
90fa3b2da0|2026-10-20|docs: record the listBundles names argument in the upgrade guide
e519d9e55c|2026-10-19|docs: explain the optional plugin reference cwd
b589566793|2026-10-19|docs: document the exported plugin reference API
d4e858b38b|2026-11-11|docs: correct the adapter options operators configure
e8db542a05|2026-11-06|docs: regenerate the IM catalog surface and record the section pairings
```

### session（17 条）

```text
9d2a72ff0f|2026-11-27|feat(session): archive idle SQLite Sessions and add on-demand store compaction (#9362)
7f4125dff6|2026-11-27|fix(session): lead breadcrumbs and fork Workspaces through side sources
325d9448c5|2026-11-26|fix(session): follow only subagent creators in IM chat inheritance and descendant logs
ecdcb1bc12|2026-11-26|feat(session): record a side conversation's source as parentSession and classify consumers by origin
870c1d5c7e|2026-11-26|fix(session): list Sessions again after a damaged database is recovered
295666619f|2026-11-26|perf(session): use 16 KiB pages to reduce the padding around large values
febabea5cf|2026-11-26|refactor(session)!: report a locked database on every platform instead of replacing it
f2ab8c2f7b|2026-11-26|fix(session): report why a database could not be moved aside, never the internal tag
555d242441|2026-11-26|fix(session): assert each platform's real behaviour when a locked database cannot move
354e9ae8f5|2026-11-26|fix(session): keep a locked database in place when Windows refuses to move it
0e56ff698b|2026-11-26|fix(session): recover an unusable database, keep planner statistics, and carry over damaged frames
6da7ed3f6e|2026-11-25|refactor(session): keep the SQLite store's SQL in versioned .sql resources
aeb1cfbfcf|2026-11-25|fix(session): carry over the readable events of a damaged frame
cbc6457226|2026-11-25|feat(session)!: store SQLite events as rows with derived tables
8f8cba06d7|2026-11-25|docs(session): state the released SQLite reader's rejection of a side header
07ad3a4dc5|2026-11-23|perf(session): merge short SQLite frames inside the append transaction (#8674)
f1e53f10a9|2026-11-05|chore(session): record the plugin-reference message source
```

### cua-windows（15 条）

```text
17ba32e798|2026-11-27|fix(cua-windows): keep accessibility reads when elements disappear mid-traversal (#9208)
147489c7b6|2026-11-26|fix(cua-windows): label explicit executable selections by product name
c071e1f7de|2026-11-26|fix(cua-windows): hash only the helper exe and build attributes without LINQ
7bf62fbf9b|2026-11-25|fix(cua-windows): retain baseline identity with explicit app aliases
f30ec1cd3c|2026-11-25|fix(cua-windows): restore synchronous running app listing
cda435753e|2026-11-25|fix(cua-windows): preserve access to path-selected windows
a73e152055|2026-11-25|fix(cua-windows): share application consent by Shell AUMID
9cd13bcba3|2026-11-24|test(cua-windows): cover provider grant review policy
596b9f4846|2026-11-24|fix(cua-windows): scope app consent to verified Windows identities
ba5051f9e2|2026-11-24|feat(cua-windows): 支持按应用跨会话授权
b82e359cff|2026-11-23|fix(cua-windows): 关闭连接时异步观察 UIA 退订结果
b3514c6b60|2026-11-22|feat(cua-windows): 限制差分通知条数并说明返回当前树的原因
0ebce4fa57|2026-11-22|test(cua-windows): 使用无返回值的取消回调
91f339cbf4|2026-11-22|fix(cua-windows): 取消读取后重建通知基线并在退订失败时完成关闭
4abb6140a1|2026-11-22|test(cua-windows): align the fixture with shared show guidance
```

### desktop（15 条）

```text
f32796704b|2026-11-27|test(desktop): set the platform in the welcome login fixture
81098d1cdc|2026-11-27|refactor(desktop): configure Host launch options at construction
cbf20d6c93|2026-11-27|build(desktop): scope the Windows API target to the frame receiver
5cff6056ba|2026-11-27|feat(desktop): add shared texture interface and transport (#8439)
97e2dc0886|2026-11-26|fix(desktop): scope inactive channel store per instance and clarify website installer TODO
11362bad7c|2026-11-26|fix(desktop): refine version slot registration, audit outputs, and bundled dsh header
29c09b141c|2026-11-26|docs(desktop): add manual installed-upgrade testing guide
0ec3ee7428|2026-11-26|docs(desktop): add channel convergence upgrade guide and refine CI publishing docs
e0a55aff10|2026-11-26|fix(desktop): address review feedback on channel publishing, reload headers, and unused fields
42cac85266|2026-11-26|chore(desktop): remove unused installed-update manual qualification suite
630dddd1e1|2026-11-26|test(desktop): update default builder publish channel assertion in macos-signature
b1dabaf034|2026-11-25|docs(desktop): document channel convergence, decoupled publishing, and settings v1
c91cec036b|2026-11-25|chore(desktop): sync preflight types, provider config check, and client slot catalog
9f64b72129|2026-11-25|feat(desktop): migrate settings to v1, lock un-unlocked channel to stable, and send feed headers
36770db9ce|2026-11-25|ci(desktop): default packaging to stable and use channel checkboxes in publish workflows
```

### sidechat（14 条）

```text
16b99d167e|2026-11-20|fix(sidechat): open a side child whose Workspace attachment failed
01f8ec78d1|2026-11-20|feat(sidechat): record side origin and hide side conversations
81b1839aaa|2026-11-25|chore(sidechat): regenerate the client slot catalog
15a10f911c|2026-11-25|fix(sidechat): show the side tab's display title like the Session panel
59e3f8fd3a|2026-11-25|fix(sidechat): mark the side tab as a sidebar chat and address review findings
df9dd87c0e|2026-11-24|refactor(sidechat): drop an unreachable disposal guard and reuse the bound translator
1d916f72f6|2026-11-24|feat(sidechat): fork /side at the latest completed Turn like the ordinary fork
24c86d459f|2026-11-23|fix(sidechat): decline /side from a subagent conversation
33a1f7838e|2026-11-23|fix(sidechat): fork on every /side and accept a window with older pages
f843b0ce85|2026-11-23|fix(sidechat): require a started Turn before /side forks
e340e40c5b|2026-11-20|test(sidechat): cover the package and document it
f47eedc58c|2026-11-20|fix(sidechat): retain the child with its conversation facet
656036e2c9|2026-11-20|fix(sidechat): keep /side consumable and align with the release version
e11fd0c567|2026-11-18|feat(sidechat): fork /side at the newest event on screen
```

### ci（14 条）

```text
85c7db4812|2026-11-26|docs(ci): clarify machine review credential initialization
b4a15f0c34|2026-11-26|fix(ci): reserve the machine approval credential for native reviews
4b0d1aba81|2026-11-26|fix(ci): allow the approval job token to maintain issue comments
203ffa5ab9|2026-11-26|test(ci): assert the approval credential description without an unsafe matcher
58bea7183b|2026-11-25|docs(ci): distinguish secret name forwarding from value storage
1b8b42fa54|2026-11-25|fix(ci): pass only the environment secret name to the reusable job
b544b3d7ff|2026-11-25|docs(ci): specify approval environment setup and pilot verification
799da26c32|2026-11-25|fix(ci): read the approval token from the protected environment
f7b143959f|2026-11-25|test(ci): share weighted approval routing assertions
7ccf814fcb|2026-11-25|fix(ci): re-evaluate weighted approval on scoring events
d96a7026c9|2026-11-24|feat(ci): check whitespace in each pull request's changes (#9049)
ba5795bad8|2026-11-23|perf(ci): stop verify-package-dependencies from re-running the type check
61e0f9f5d0|2026-11-20|feat(ci): pilot machine-user approvals alongside the required status
d1644459fc|2026-11-18|feat(ci): approve weighted pull requests instead of gating CI
```

### client-ui-connectors（12 条）

```text
d1c116fb74|2026-11-26|feat(client-ui-connectors): draw custom MCP server rows like connector rows
b11ef6e464|2026-11-26|feat(client-ui-connectors): offer "Add MCP server" in the Connectors tab's actions slot
3049befbcf|2026-11-25|fix(client-ui-connectors): label the second connection choice "URL"
2ceacb8ad6|2026-11-25|feat(client-ui-connectors): keep custom MCP servers as MCP server rows of the profile patch
08fc687f85|2026-11-24|fix(client-ui-connectors): count credential references in every value the MCP manager expands
ddef34a176|2026-11-24|fix(client-ui-connectors): guard the Back hover style and stub the generated Remote for specs
c64b298196|2026-11-23|feat(client-ui-connectors): switch installed connectors on the Connectors tab
ff4801a02c|2026-11-23|feat(client-ui-connectors): manage custom MCP servers on the Connectors tab
546b7121a5|2026-11-23|feat(client-ui-connectors): list the Connectors bundle under Experimental plugins
b961ea967a|2026-11-23|feat(client-ui-connectors): list DingTalk on the Connectors tab
79f7762460|2026-11-23|chore(client-ui-connectors): align the package version with 0.2.3-alpha.2
4955f3a631|2026-11-19|refactor(client-ui-connectors): rename the Connectors tab package
```

### im-session-commands（11 条）

```text
65ce0eed4a|2026-11-18|test(im-session-commands): cover expired pending receipt pruning and update retentionMs catalog doc
5af01cc0ea|2026-11-18|docs(im-session-commands): match exact interrupted reply text from locale.ts
2e61a42d73|2026-11-18|docs(im-session-commands): document interrupted reply and two-phase pending receipt lifecycle
55173e8f2c|2026-11-18|fix(im-session-commands): roll back pending receipt on undefined passthrough and prune aged pending rows
c2f504d86d|2026-11-18|fix(im-session-commands): persist pending command intent before side effects
33e76d0e5b|2026-11-18|docs(im-session-commands): document command token boundary in README
e28742560d|2026-11-17|docs(im-session-commands): mark Model Experience as indirect for passthrough commands
d65acee133|2026-11-17|refactor(im-session-commands): narrow StoredCommandReceipt.reply to string
5315db9e62|2026-11-17|fix(im-session-commands): join /status and /help reply lines with newlines
13222bc40e|2026-11-16|test(im-session-commands): type earlyEvent as ImMessageEvent for oxlint
27ae51af2d|2026-11-16|fix(im-session-commands): settle ready before closing domain on startup failure
```

### connectors（11 条）

```text
86382c21e6|2026-11-19|feat(connectors): list Tencent Meeting on the Connectors tab
d2059d2c7a|2026-11-19|refactor(connectors): fold the Connectors bundle and its tab into one package
aedea2d846|2026-11-19|refactor(connectors): drop the inline switch, card filter, and master switch from the Connectors tab
d996ea1d1b|2026-11-18|chore(connectors): align the package versions with 0.2.2-rc.4
eb4da40805|2026-11-16|docs(connectors): answer the review's documentation threads
59f6a9d31a|2026-11-06|test(connectors): follow master's optional BundleInfo update field
207e89bd58|2026-11-06|fix(connectors): open an installed connector from its whole row
01b5eff140|2026-11-05|feat(connectors): leave the bundle off the Plugins lists until enabled
71bb7c7310|2026-11-05|feat(connectors): show a feature preview on the Connectors bundle's page
e966b1b2a7|2026-11-05|feat(connectors): show brand icons and the Installed list switch in the Connectors tab
0ade56dc91|2026-11-03|feat(connectors): add the experimental Connectors tab
```

### vendor/qq（11 条）

```text
944759c1dd|2026-11-17|fix(vendor/qq): record ext_info.ref_idx in SentPart.aliases
89799500d6|2026-11-17|fix(vendor/qq): record message_scene.ext.msg_idx in InboundMessage.aliases
76b4150037|2026-11-17|fix(vendor/qq): send heartbeat sequence number in d field per gateway protocol
3b78681115|2026-11-17|fix(vendor/qq): classify token endpoint errors and HTTP status in AccessToken
666b3fef2b|2026-11-17|docs(vendor/qq): align PassiveManager.max JSDoc with ticketed-window retention
46e1b3be77|2026-11-17|fix(vendor/qq): exempt live ticketed windows from passive LRU eviction
54762ed1aa|2026-11-17|docs(vendor/qq): distinguish decode vs receive failure handling in gateway comment
ee283e940d|2026-11-17|fix(vendor/qq): abort per-connection signal synchronously on receive failure to stall queued frames
0dc2ac831f|2026-11-17|fix(vendor/qq): remove close listener inside handler instead of 3rd addEventListener arg
2064f32829|2026-11-17|fix(vendor/qq): advance resume seq only after bot.receive persists
2897e34d14|2026-11-17|fix(vendor/qq): keep gateway close listener across WsClientBase abort for 4006/4007
```

### plugin-manager（9 条）

```text
bbe41ee844|2026-11-26|fix(plugin-manager): show page failures in a card with a one-line retry
3f69e246c1|2026-11-13|feat(plugin-manager): count refresh checks on the Refresh button
29d2f63066|2026-11-05|fix(plugin-manager): wait for a running check and announce refresh progress
882f93a09a|2026-11-05|feat(plugin-manager): show refresh progress beside the Refresh button
6f62ce2e39|2026-11-17|docs(plugin-manager): document failedChange parameters
20bd44c844|2026-11-17|fix(plugin-manager): scroll long update outcomes and skip approval after disposal
993eb22b5f|2026-11-17|fix(plugin-manager): save update approvals before removing the installed version
e0012d693e|2026-11-17|fix(plugin-manager): refuse stale update approvals before removal
2111ad892a|2026-11-17|fix(plugin-manager): allow blocked build scripts when updating a plugin
```

### ui-settings-models（9 条）

```text
39c086c7d5|2026-11-25|fix(ui-settings-models): show no hint below a cleared API key
f3557fa9da|2026-11-25|fix(ui-settings-models): read a cleared API key as a field without a saved key
0c5e64abb1|2026-11-25|fix(ui-settings-models): show a saved API key read-only with replace and clear actions
a7a17d687c|2026-11-25|feat(ui-settings-models): report a refused save at the field that caused it
eae8f05f43|2026-11-24|feat(ui-settings-models): show a pi-ai provider row as a pi-ai route
b301dfa086|2026-11-24|fix(ui-settings-models): keep a failed model fetch in view while the list is folded
03fbc5b092|2026-11-23|feat(ui-settings-models): mark a draggable model row with six dots on hover
9c8cf4ab0a|2026-11-22|fix(ui-settings-models): clarify saved API key replacement
49d1474b7a|2026-11-20|feat(ui-settings-models): fold model rows to text and split the editor into sections
```

### plugins（9 条）

```text
e32cfc3608|2026-11-17|fix(plugins): keep plugin mentions in sent messages and keep listBundles without arguments
8eb9996892|2026-11-11|fix(plugins): keep a cited step running when the profile cannot be read
2712eb8b75|2026-11-06|refactor(plugins): register plugin references on the manager context
20c5b606d7|2026-10-20|test(plugins): compare every listed bundle when read by name
c0d69b1f54|2026-10-20|refactor(plugins): take listBundles names in an options object
a9c2116b13|2026-10-20|refactor(plugins): filter listBundles by optional package names
e77e8ba219|2026-10-20|perf(plugins): read only the cited bundles for plugin references
bab3d111f4|2026-10-19|fix(plugins): keep cited plugin context safe when profile reads fail
ed2de80d4c|2026-10-19|fix(plugins): describe cited bundles from the manager's bundle list
```

### ui-renderer（8 条）

```text
a937361bb8|2026-11-25|refactor(ui-renderer): keep whole-viewport selection local
1f1590430e|2026-11-25|refactor(ui-renderer): bind document hooks to the application mount
897ab671f6|2026-11-25|feat(ui-renderer): scope opted-in package styles on existing slot roots (#9033)
22cc784439|2026-11-23|feat(ui-renderer)!: expose a DOM root for each rendered list item
cb9a4a8a6d|2026-11-23|test(ui-renderer): cover Factory roots and document selector migration
8cf079a9bd|2026-11-23|feat(ui-renderer)!: expose rendered Factory and local replacement roots
348558376c|2026-11-23|fix(ui-renderer): preserve the supplying slot across HOC forwarding
db80535277|2026-11-22|feat(ui-renderer)!: expose HOC children outlets
```

### ui-plugin-manager（8 条）

```text
4b290afda6|2026-11-26|docs(ui-plugin-manager): name error in the install failure JSDoc
8c1e598b1e|2026-11-26|refactor(ui-plugin-manager): keep the Host's management error whole
29cc55c76f|2026-11-25|fix(ui-plugin-manager): skip activation popup when enabling from bundle detail page
0428d36e56|2026-11-27|feat(ui-plugin-manager): show a contributed tab's own page under a crumb
308ecaf1c2|2026-11-26|fix(ui-plugin-manager): keep a switch busy until the re-read shows its new state
87811f3dbf|2026-11-16|refactor(ui-plugin-manager): render a tab's bundle switch through a Factory
37611026c2|2026-11-05|feat(ui-plugin-manager): give contributed tabs the Installed list switch
c420c611b0|2026-11-03|feat(ui-plugin-manager): leave the official connectors to the Connectors tab
```

### fs（8 条）

```text
4e4a0f1bc2|2026-11-23|fix(fs): bound ssh byte writes before sending and drop the derived byte count
0808eb8248|2026-11-23|feat(fs): write exact bytes through the filesystem seam
beb365a3be|2026-11-23|docs(fs): name the shipped presets that offer apply_patch in the tool catalog
b682d28762|2026-11-23|docs(fs): record apply_patch following edit in its own Agent Note
e0c79d0cd1|2026-11-23|feat(fs): default apply_patch to the edit switch
ed03eb53eb|2026-11-23|feat(fs): enable apply_patch in the ptc and cordis presets and the PTC overlay
01138b2ce0|2026-11-23|fix(fs): re-enable apply_patch in dsh-base and the standard preset
f187020531|2026-11-03|fs: write exact bytes, and stage an attached IM file with them
```

### core-guidelines（8 条）

```text
218ed6cf8c|2026-11-27|docs(core-guidelines): simplify G.3 wording
886df47b21|2026-11-27|docs(core-guidelines): state that G.3 initial lists are written once and review rejects added entries
9f291d4df6|2026-11-27|docs(core-guidelines): add G.3 gating new rules whose violations a script can detect
f66341724f|2026-11-26|docs(core-guidelines): scope P.1 to static sections and cross-call habits
5af407667d|2026-11-26|docs(core-guidelines): add P.1 keeping tool guidance in tool descriptions
e455040384|2026-11-24|docs(core-guidelines): add B.2 registry rule for independent config entries
9da5579ed7|2026-11-24|docs(core-guidelines): clarify B.1 cleanup and append alternatives
9e7ac0ea21|2026-11-24|docs(core-guidelines): ban loops that poll Agent state
```

### review（7 条）

```text
62cf3da4d0|2026-11-20|fix(review): refresh machine approval after a delegated review is dismissed
1dddea58e5|2026-11-20|test(review): share delegation fixtures and isolate machine publication cases
b3e38f8104|2026-11-20|docs(review): keep legacy publisher requirements in active guidance
4f40e68900|2026-11-20|docs(review): distinguish native approvals from singleton team enforcement
97d03fdd11|2026-11-20|fix(review): restrict machine writes to the selected pull request
28da47a09d|2026-11-20|docs(review): verify native team enforcement before retiring status
ca00b2073f|2026-11-20|docs(review): describe the machine approval pilot and cutover criteria
```

### session-controller（7 条）

```text
181e7bdf1b|2026-11-27|fix(session-controller): keep the selected account model when signing in again
7c96f353f6|2026-11-27|test(session-controller): share the attaching Workspace stub between fork Workspace cases
babec62818|2026-11-25|test(session-controller): type the preflight probe as a rejecting stat
71234cc1f9|2026-11-25|fix(session-controller): refuse side forks of subagents and viewer-set origins before any work
477adb30df|2026-11-24|fix(session-controller): keep subagent and side Sessions out of the search result limit
7b178a4298|2026-11-20|fix(session-controller): satisfy lint on fork origin check and refresh jsdoc snapshot
9a87c7ad30|2026-11-17|test(session-controller): activate fixture dependencies before use
```

### vendor/lark（7 条）

```text
60335d7557|2026-11-18|test(vendor/lark): pin prototype-key fallback in prepare.spec.ts
7e3f3865be|2026-11-18|fix(vendor/lark): use null-prototype maps in prepare.ts
f0656cdafc|2026-11-17|fix(vendor/lark): mark HTTP 200 answers missing data as published: unknown
fcda5bd526|2026-11-17|fix(vendor/lark): wrap card callback answers in { code: 200, data } envelope
ec3cbd1b61|2026-11-17|fix(vendor/lark): preserve retryAfterMs, body, and HTTP 429 classification in AccessToken
27805d4141|2026-11-17|fix(vendor/lark): preserve target.chat.type in SentPart.referrer.chatType
06ed53981d|2026-11-17|fix(vendor/lark): use 'direct' instead of 'p2p' for LarkChatKind
```

### vendor/im（7 条）

```text
542d33ec92|2026-11-17|docs(vendor/im): fix ResponseLike/responseOf JSDoc and cover Lark ResponseLike classify
e5ba1b67a1|2026-11-17|fix(vendor/im): forward AbortSignal through editPayload and bound abort-close
80994df329|2026-11-17|fix(vendor/im): match structural ResponseLike in responseOf for undici responses
530297c901|2026-11-17|fix(vendor/im): drop invalid LarkApiError.response and vi reference in bot.spec.ts
2fe42e3cf2|2026-11-17|fix(vendor/im): mark all token acquisition failures as published:no
8fc9993f64|2026-11-17|fix(vendor/im): use valid WHATWG WebSocket close code 3000 instead of 1011/1008
4acf74cfb6|2026-11-17|fix(vendor/im): report platform thread and referrer on SentPart
```

### voice-input（5 条）

```text
ad37028b17|2026-11-22|docs(voice-input): add the cloud-default upgrade guide and refresh the bundle README
f89a521c3a|2026-11-22|refactor(voice-input): read the bounded recognition response through stream iteration
9ba1b3437b|2026-11-22|fix(voice-input): describe API-key cloud recognition in the voice bundle summary
be489c4fc7|2026-11-22|refactor(voice-input): recognize cloud speech through ctx.deepseekAuth and /v1/tools/asr
fadf0ca9f4|2026-11-06|feat(voice-input): recognize speech with DeepSeek cloud ASR after sign-in
```

### ui-chat（5 条）

```text
c5b48f0d81|2026-11-24|fix(ui-chat): show the retry attempt count in parentheses after the title
d6a89840ff|2026-11-24|fix(ui-chat): show completed work while a running step group thinks
afdad7798f|2026-11-17|fix(ui-chat): start wide table scroll at the message column
b4aa63933a|2026-11-16|fix(ui-chat): keep the table spacer on the wrapper's width and clear of the turn rail
3787087840|2026-11-16|fix(ui-chat): move wide tables into the empty lead before scrolling
```

### source（5 条）

```text
53081afea9|2026-11-11|fix(source): expose native disposer semantics and library metadata
08a6bc6321|2026-11-11|fix(source): connect through ready Schedule and drain owned input
29c91140a1|2026-11-11|test(source): record task input and verify published composition
f5c873841f|2026-11-11|test(source): pin published exports and drain failed-test work
265ea2557f|2026-11-11|feat(source): compose typed source instances and deliver task input
```

### llm（5 条）

```text
cea924c583|2026-11-27|refactor(llm): keep INVALID_TOOL_ARGUMENTS out of the plugin entry exports
93d9ded727|2026-11-26|feat(llm): 在 DeepSeek 推理请求头中标记子代理和直接父会话 (#9298)
d7961599b8|2026-11-24|refactor(llm): rename isModelListed to isModelInCatalog
750c57f21a|2026-11-24|fix(llm): check catalog membership through the llm service
508e0029d8|2026-11-24|test(llm): keep the Files upload cancel regression spec
```

### client-modules（5 条）

```text
77f8685a5d|2026-11-26|fix(client-modules): write a repeated load attempt once in import failures
e020f1e180|2026-11-24|refactor(client-modules): install the Realm registry from its plugin
3bb1b55790|2026-11-24|refactor(client-modules): keep one iframe per resident package
b9d469efc2|2026-11-24|refactor(client-modules): choose script placement when a package loads
c813f27703|2026-11-24|refactor(client-modules): pin script Realm placement until page reload
```

### connection（5 条）

```text
aa7777778d|2026-11-17|fix(connection): announce the launch URL a surface without a browser credential needs
9c661cc6f3|2026-11-10|revert(connection): drop the open browser surface from this branch
1fdb5f3c30|2026-11-05|test(connection): obtain the open-face credential double without an unknown cast
09dd71178f|2026-10-30|docs(connection): re-record the browser-surface section pairing
aa5470b319|2026-10-30|connection: own the browser surface when DSH_CONNECTION_OPEN=1
```

### revert（4 条）

```text
b938f4fb4e|2026-11-25|revert: keep activation guidance when enabling from the bundle detail page
6fd18391a2|2026-11-25|revert: merge short SQLite frames inside the append transaction (#8674)
24c4f6da8c|2026-11-17|revert: remove SessionController private-owner documentation and test
78662a5ac6|2026-11-17|revert: restore SessionController initialization
```

### deps（4 条）

```text
e2e0af8159|2026-11-27|build(deps): upgrade the client to React 19 (#9217)
cc2d601b8b|2026-11-25|fix(deps): keep the exact zod pin
dfe4bfa821|2026-11-24|fix(deps): declare zod wherever a dependency requires it as a peer
7230977ac0|2026-11-24|fix(deps): install one zod copy from npm
```

### plugin-recommendations（4 条）

```text
2850ff90f9|2026-11-25|refactor(plugin-recommendations): take the official connectors from a generated catalog
fab54d83ea|2026-11-25|fix(plugin-recommendations): keep connector cards truthful after repeated failures
45d04ebe04|2026-11-24|feat(plugin-recommendations): offer the connector card when an enabled connector lacks its account
00e4adcaa1|2026-11-24|feat(plugin-recommendations): recommend official connectors and install them from the card
```

### ui-primitives（4 条）

```text
c4bd90e20d|2026-11-27|test(ui-primitives): read the risk confirmation stylesheet from src/client
90d4cc6ba8|2026-11-25|fix(ui-primitives): wrap an unbroken path or command in a risk confirmation
9e2f9fea4b|2026-11-24|refactor(ui-primitives): keep the inspect scope as a plain data attribute
0dbb76ef49|2026-11-24|fix(ui-primitives): preserve menu groups across list registrations
```

### cli（4 条）

```text
0daacca2ed|2026-11-27|feat(cli): leave heap diagnostics when a source launch runs out of memory
ece60ba9c7|2026-11-23|fix(cli): drain event loop instead of calling process.exit on CLI completion
6c448d39ff|2026-11-22|docs(cli): describe the completed version invocation
c8f38d5b5e|2026-11-22|fix(cli): exit naturally after printing the version
```

### sandbox-policy-git（4 条）

```text
44cf4df49c|2026-11-20|fix(sandbox-policy-git): bind the grant to its directory and Agent, and refuse pointer files the Session can write
6a870ae6a8|2026-11-20|docs(sandbox-policy-git): title the plugin "链接工作树的 Git 沙箱策略" in Chinese
3773e1fb5d|2026-11-18|test(sandbox-policy-git): pin the grant for Agents announced as resume, clear, and compact
9734c86e62|2026-11-18|feat(sandbox-policy-git): grant a linked worktree's repository Git directory to the Session working in it
```

### read-aloud（4 条）

```text
e1c570927c|2026-11-24|fix(read-aloud): keep amounts of money out of inline formulas
70091d14e0|2026-11-24|feat(read-aloud): match the speaker glyph to its row and open the details with a feature preview
8430c2d939|2026-11-24|feat(read-aloud): choose the voice and hear a sample in the bundle details
0826753829|2026-11-24|feat(read-aloud): read replies aloud with segment-paced synthesis
```

### office-kit（4 条）

```text
9acd1158b5|2026-11-24|fix(office-kit): report a missing Poppler executable as unavailable
5cb2df5be6|2026-11-24|refactor(office-kit): drop redundant render guards
8909bf19fc|2026-11-24|refactor(office-kit): check PDF page limits after rendering
b302da83c8|2026-11-23|feat(office-kit): render PDFs with Poppler before LibreOffice
```

### subagent（4 条）

```text
315d12af70|2026-11-27|feat(subagent): choose a default Subagent model on the Plugins page (#9373)
e65f956950|2026-11-24|fix(subagent): harden child model selection after review
219a05fe0d|2026-11-23|feat(subagent): select cold child models through maintenance restoration
04a735f556|2026-10-25|feat(subagent): persist model choices outside descriptors
```

### llm-pi-ai（3 条）

```text
50669559f5|2026-11-27|fix(llm-pi-ai): report invalid tool arguments as a retryable INVALID_TOOL_ARGUMENTS failure
72ad2d1d63|2026-11-24|feat(llm-pi-ai): leave the Models page and settings as they are for provider rows
56a4108722|2026-11-24|feat(llm-pi-ai): add provider rows for routes that another layer supplies
```

### workspace-changes（3 条）

```text
d6bb7edd5d|2026-11-25|docs(workspace-changes): re-record README translation pairing
2b1d214907|2026-11-25|docs(workspace-changes): drop inaccurate tool wait bound
07cc469c10|2026-11-25|fix(workspace-changes): give up a git command after 3 s instead of 30 s
```

### probe（3 条）

```text
7bdd695d65|2026-11-25|ci(probe): remove the temporary environment marker attribution probe
bd00ad4a67|2026-11-23|ci(probe): select protected and control modes with literal marker assertions
976cac1312|2026-11-23|ci(probe): add manual environment marker attribution probe
```

### cordis（3 条）

```text
e3e6d7dcd3|2026-11-24|test(cordis): drop the upstream http name from the spec summary
3cb1933c85|2026-11-24|chore(cordis): sync vendored http to @cordisjs/http 1.6.0
0f6b7f2449|2026-11-23|refactor(cordis): register Host inspect providers in cordis-host-runner
```

### ui-workspace（3 条）

```text
fc1c6dd227|2026-11-25|fix(ui-workspace): place Manual forks directly above their source
525d631020|2026-11-21|refactor(ui-workspace): name the selected-row helper after its result
fa63faa0df|2026-11-21|fix(ui-workspace): keep the parent row selected while viewing a subagent Session
```

### notes（3 条）

```text
b819c9f9da|2026-11-26|docs(notes): record the permission-controller model and key choices for CUA attributes
b8f78f12ed|2026-11-23|docs(notes): describe the current SDK/Desktop comparison in the apply_patch note
dd902b04fa|2026-11-18|docs(notes): replace repository URLs with issue references
```

### ui（3 条）

```text
9dee11e36b|2026-11-25|docs(ui): limit preview showcase rule to Session content
82ddef3dd8|2026-11-25|docs(ui): require PR preview showcase to show changed rendering
72882d06fc|2026-11-20|feat(ui): align retry and delivery rows with tool rows
```

### workspace-files（3 条）

```text
3731cd9319|2026-11-23|test(workspace-files): cover directory link cycles in listing and search
3c076d74ff|2026-11-20|fix(workspace-files): judge a directory's descent from the backend's spelling
6d2e0ea408|2026-11-20|feat(workspace-files): browse directory links that resolve outside the workspace
```

### mcp-client（3 条）

```text
ef850884df|2026-11-24|fix(mcp-client): keep the expired connection open for the reconnect delay
e4f9506d5f|2026-11-24|fix(mcp-client): send a call rejected for its session again after reconnecting
afad4cd500|2026-11-21|fix(mcp-client): reconnect after the server forgets the Streamable HTTP session
```

### ui-conversation（3 条）

```text
fe394cc0b4|2026-11-26|fix(ui-conversation): keep composer resize handling out of ResizeObserver loops
68c2c2dca2|2026-11-24|refactor(ui-conversation): import slot contract types at the top of slots.ts
5127dd5df0|2026-11-24|refactor(ui-conversation): address View focus by kind and export the inspect scope
```

### todo（3 条）

```text
dbd710a9de|2026-11-27|docs(todo): clarify reminder guidance in Chinese
bbb2dadeef|2026-11-27|test(todo): isolate reminder loader lifecycles
ad9c7144d2|2026-11-24|feat(todo): remind agents to reconcile stale task lists
```

### scripts（3 条）

```text
e84374f19b|2026-11-28|test(scripts): check external TypeScript consumers of three Client packages
30dac4237f|2026-11-28|feat(scripts): require /client where the package root reuses ./client types
e1cb605559|2026-11-27|feat(scripts): read SlotMap merges under both ui-slots module names
```

### office（3 条）

```text
c72724b42e|2026-11-28|feat(office): add experimental office preview by frame forwarding bundle (#8441)
92e65be447|2026-11-26|fix(office): upgrade LibreOffice Kit to 0.2.4 and select its glibc engines on Linux
284670f1eb|2026-11-23|refactor(office): rename the Office tools to document_*
```

### im-adapter-lark（3 条）

```text
25c4b65947|2026-11-02|docs(im-adapter-lark): drop the deleted CardKit route reference
7826353052|2026-11-02|refactor(im-adapter-lark): delete the CardKit entity path
cfc15c1bc4|2026-11-02|fix(im-adapter-lark): edit card messages instead of streaming a card entity
```

### ptc（3 条）

```text
4f87aa6b34|2026-11-24|fix(ptc): describe read output as line-numbered content
aed92f10cc|2026-11-24|feat(ptc): tell the model what inspecting a tool result shows
5d41ead1c5|2026-11-24|test(ptc): report diagnostics on protocol classification mismatch
```

### ui-layout（3 条）

```text
b897727be4|2026-11-20|fix(ui-layout): fade the fullscreen fill without a stacking context
cc87340206|2026-11-20|fix(ui-layout): fade macOS fullscreen sidebar materials
eb5ae56b0a|2026-11-20|feat(ui-layout): use the solid web sidebar fill in macOS fullscreen
```

### ui-tool（2 条）

```text
6655120e59|2026-11-25|feat(ui-tool): show the current sub-call under a collapsed running program call
8b04316918|2026-11-27|feat(ui-tool): fold run_code subcalls  (#8834)
```

### cli-account（2 条）

```text
cfe3319a70|2026-11-22|fix(cli-account): reset the unprepared account once nothing is missing
930997545c|2026-11-21|feat(cli-account): prepare step for CLI and skills downloads
```

### connector（2 条）

```text
cef6fbecd4|2026-11-24|docs(connector): redraw the Connectors and Linear previews
98152040cb|2026-11-24|fix(connector): drop the word "plugin" from the connector titles
```

### time-context（2 条）

```text
1f44b874a4|2026-11-24|fix(time-context): wrap the time reading in <system-reminder>
f21039b254|2026-11-23|refactor(time-context): read browser time zones only from the projection
```

### mcp-manager（2 条）

```text
1b759b9de1|2026-11-26|fix(mcp-manager): refuse a server row's enabled field in the row schema
720075b06e|2026-11-26|feat(mcp-manager): declare a managed server as its own row beside the servers dictionary
```

### snapshot（2 条）

```text
b86e7bf3b7|2026-11-23|test(snapshot): align recorded skill text and shipped tool catalogs with the document names
2873dceba6|2026-11-23|test(snapshot): refresh recorded sessions for the document tool names
```

### ui-trajectory（2 条）

```text
99aefb9fd4|2026-11-20|fix(ui-trajectory): omit the delivery note for initial and rebuilt prompts
35e2eac90e|2026-11-20|feat(ui-trajectory): present system updates as Update, System Prompt, and Tools
```

### tool-cordis（2 条）

```text
2f442ff103|2026-11-18|chore(tool-cordis): regenerate api-catalog for async ImSessionHost.agent
7ac3692f26|2026-11-18|chore(tool-cordis): regenerate api-catalog for ImIntake.drainAnnouncements
```

### lark（2 条）

```text
e5347f6889|2026-11-20|fix(lark): set non-empty name on form submit buttons (Feishu 200530)
cda7a4e262|2026-10-30|lark: hand a card's pictures back as images
```

### release（2 条）

```text
ce1f41c8e1|2026-11-28|test(release): brace the manifest helper in the vendor baseline spec
94d186500a|2026-11-28|fix(release): read vendor versions at the last Cordis release tag
```

### environment（2 条）

```text
4c52bb7458|2026-11-26|docs(environment): drop the repeated handle sentence from define
61060fc11d|2026-11-26|refactor(environment)!: pass the environment handle to each runner call
```

### forge-gitlab（2 条）

```text
7c4c53fb65|2026-11-23|fix(forge-gitlab): select a reviewed merge request by the user's own review state
76cf07cf72|2026-11-20|fix(forge-gitlab): read one merge request per status query by default
```

### sandbox（2 条）

```text
b0ece668f9|2026-11-27|refactor(sandbox): derive the weaker-mode no-op from WIDER_MODES
2cc4d25bba|2026-11-27|feat(sandbox): accept a weaker sandbox_permissions request as a no-op
```

### upgrade-guide（2 条）

```text
fe3065735f|2026-11-25|docs(upgrade-guide): record the workspace-changes timeout default
cfb4ba4236|2026-11-24|docs(upgrade-guide): record the time-context reminder frame
```

### snapshots（2 条）

```text
1fea5c4fc2|2026-11-27|test(snapshots): keep the recovered reply independent of the failed attempt
ddf0222076|2026-11-23|test(snapshots): refresh the ptc and Creator Web recordings for apply_patch
```

### forge-session（2 条）

```text
8bc9a4bd45|2026-11-26|test(forge-session): bound the waits for lookup bindings by the lookup deadline
b9ccc94b06|2026-11-24|test(forge-session): bound the wait for the bindings that follow a program
```

### im,im-session-commands（1 条）

```text
b3568da86b|2026-11-18|test(im,im-session-commands): fix typecheck errors in new test cases
```

### adapter-qq（1 条）

```text
dc6a0bfc7e|2026-11-25|fix(adapter-qq): name platform failures, answer clicks, render mentions (#9190)
```

### desktop-publisher（1 条）

```text
6a5078a885|2026-11-25|feat(desktop-publisher): decouple target channels from packaged channel
```

### fix（1 条）

```text
ccf9eab830|2026-11-24|fix: include the underlying reason in wrapped Remote failure messages
```

### agent-preset（1 条）

```text
67cc466476|2026-11-23|docs(agent-preset): keep the dsh-doc practices read within the pruner budget
```

### skills（1 条）

```text
4e20f87dea|2026-11-23|docs(skills): remind authors and reviewers to keep the SDK and Desktop standard context aligned
```

### ui-connector-account（1 条）

```text
3aa26f9404|2026-11-23|feat(ui-connector-account): render one account through the `connector.account` Factory
```

### preview（1 条）

```text
52ae8dc6cd|2026-11-24|ci(preview): show the Web blank-Session catalog on the snapshot diff page
```

### remote-connection（1 条）

```text
7ab433338c|2026-11-25|fix(remote-connection): redeem QR logins on source launches
```

### webworker-runtime（1 条）

```text
f9bbfe07ff|2026-11-25|test(webworker-runtime): add a wide table sample Session to the preview workspace
```

### plugin-market（1 条）

```text
3d60528091|2026-11-26|test(plugin-market): keep network failure words out of repository fixture paths
```

### im-core（1 条）

```text
5be3ea0aac|2026-11-02|fix(im-core): close a spent streaming window in place
```

### python（1 条）

```text
22ce7e423e|2026-11-24|test(python): align packaged Office skill snapshots with the shipped description
```

### ui-sidebar（1 条）

```text
1e521a2861|2026-11-24|test(ui-sidebar): keep the reduced-motion helper for the fullscreen fade spec
```

### typert（1 条）

```text
5b24bd5258|2026-11-27|fix(typert): compare merged symbols when resolving package exports
```

### session-log-export（1 条）

```text
26f6eee9ee|2026-11-26|test(session-log-export): cover exporting a side conversation with its own subagents
```

### config-editor（1 条）

```text
bf02f7e1fb|2026-11-25|feat(config-editor): insert, remove, and edit rows of the profile patch
```

### client-ui-stats（1 条）

```text
e255853b03|2026-11-27|perf(client-ui-stats): fold and publish wide PTC runs linearly (#9420)
```

### timeline（1 条）

```text
798ac35ff1|2026-11-27|fix(timeline): refine report cards, child links, zoom scale, and playback controls (#9374)
```

### rescope（1 条）

```text
5840375a69|2026-11-24|docs(rescope): re-record the http row translation pairing
```

### agent-loop（1 条）

```text
da3ba0f245|2026-11-26|feat(agent-loop): recover inbox claims before step start (#9145)
```

### lint（1 条）

```text
c1093c65a1|2026-11-26|test(lint): copy the Oxlint contract repository from the Git index
```

### ui-settings-account（1 条）

```text
04558189ba|2026-11-27|docs(ui-settings-account): describe the default model a login keeps
```

### webworker-preview（1 条）

```text
03439d43c7|2026-11-25|feat(webworker-preview): start the Preview on a keyless mock model
```

### cua-bundle（1 条）

```text
a0d57ee4eb|2026-11-20|feat(cua-bundle): redesign feature preview SVGs with platform-agnostic multi-window layout
```

### app-boot（1 条）

```text
1c3c02b9b6|2026-11-24|fix(app-boot)!: load bundle plugin rows from the packages their bundles select (#9038)
```

### module-graph（1 条）

```text
49607d7838|2026-11-23|docs(module-graph): regenerate for the cordis-host-runner app-boot edge
```

### ptc-runtime-node（1 条）

```text
ec62bb7169|2026-11-26|test(ptc-runtime-node): observe hot-loop readiness without the child's control pipe
```

### feishu（1 条）

```text
4488e61c6e|2026-11-20|feat(feishu): download lark-cli in the account check when it is missing
```

### dsh（1 条）

```text
bb64ccbbf1|2026-11-28|release(dsh): 0.2.3-alpha.3
```

### ui-responsive（1 条）

```text
b6fb171069|2026-11-24|feat(ui-responsive): add document portal and viewport hooks
```

### vendor/fetch-file（1 条）

```text
0071aeb76f|2026-11-18|fix(vendor/fetch-file): honor init.signal during fileTypeFromStream sniffing
```

### ui-settings-general（1 条）

```text
4414d6291a|2026-11-25|feat(ui-settings-general): hide channel selector until 5-click version confirmation
```

### linear（1 条）

```text
caca770c23|2026-11-24|fix(linear): draw the Linear icon as the logomark on a white disc
```

### mcp-account（1 条）

```text
1a9844db0f|2026-11-23|feat(mcp-account): register an MCP account without a bundle package
```

### development（1 条）

```text
acf8daa08e|2026-11-27|docs(development): warn that heap diagnostics contain credentials
```

### vendor/http（1 条）

```text
c1a26ad4c5|2026-11-17|fix(vendor/http): combine caller signal with AbortSignal.any to avoid listener accumulation
```

### frame-forwarding（1 条）

```text
f7cb4926dc|2026-11-27|feat(frame-forwarding): video-frame forwarding support (#8440)
```

### agents（1 条）

```text
2ee08e0abd|2026-11-25|docs(agents): move preview showcase rule to root AGENTS.md
```

### repeat-tool-reminder（1 条）

```text
3a0d5f0d0b|2026-11-27|fix(repeat-tool-reminder): stop reminding repeated subagent and job waits (#9195)
```

### webworker-packer（1 条）

```text
97d68a06ce|2026-11-25|refactor(webworker-packer): share the composed-row override between patches
```

### headless（1 条）

```text
02282f5d8d|2026-11-23|fix(headless): 保留 preset 配置，修复会话恢复和子代理轮次清理 (#8981)
```

### 无 scope / 其他（44 条）

```text
653699f835|2026-11-27|Merge pull request #9411 from deepseek-harness/plugin-compat-drop-plugin-cache
ff59acff90|2026-11-27|Merge pull request #9386 from deepseek-harness/fix/plugin-compat-types-runner
32c74749bd|2026-11-27|Merge pull request #9395 from deepseek-harness/plugin-compat/sample-2026-11-27-45951537304-1
25bd1d5144|2026-11-27|Merge pull request #9389 from deepseek-harness/plugin-compat-sample-refresh
36e6d3531a|2026-11-27|Merge pull request #8719 from deepseek-harness/community-plugin-compatibility-ci
baee151ff9|2026-11-27|Merge pull request #8443 from deepseek-harness/community-plugin-compatibility
74cf97c265|2026-11-27|Merge pull request #8882 from deepseek-harness/turtle/scoped-tool-registries
5b0daea245|2026-11-26|Merge pull request #9353 from deepseek-harness/fix/flaky-github-ready-review
4ec03d746d|2026-11-26|Merge pull request #9350 from deepseek-harness/fix/stats-prepend-test-order
1817906656|2026-11-26|Merge pull request #9122 from deepseek-harness/fix/stats-prepend-scroll
3f5fdd5a2f|2026-11-26|Merge pull request #7840 from deepseek-harness/turtle/remote-tool-executor-d0d21ac6d7e4
67ccd52835|2026-11-26|Merge pull request #9285 from deepseek-harness/client-isolation-scoped-css-and-media
0c3667edc0|2026-11-26|Merge pull request #9243 from deepseek-harness/fix/flaky-cua-mcp
7b97808fc5|2026-11-26|Merge pull request #9229 from deepseek-harness/fix/flaky-browser-use-mcp
67dddc0dc6|2026-11-25|Merge pull request #9216 from deepseek-harness/fix/react-18-19-compat
d3d7307b92|2026-11-25|Merge pull request #8662 from deepseek-harness/turtle/dev-desktop-home-47628c18e486
7355ddbb7d|2026-11-25|Merge pull request #8966 from deepseek-harness/feat/liveshare-share-reconnect
e46259e5cb|2026-11-25|Revert "fix(web): space consecutive Markdown images like paragraphs"
b5f68db74c|2026-11-24|Merge pull request #8454 from deepseek-harness/feat/liveshare-registration-check
8eb8ed7678|2026-11-24|Merge pull request #9074 from deepseek-harness/page-input-hooks
18e5eaef80|2026-11-24|Merge pull request #8423 from deepseek-harness/feat/forge-change-request-links
36b5d06fbb|2026-11-23|Merge pull request #9009 from deepseek-harness/test/bench-phase-retry
edc5a1e932|2026-11-23|Merge pull request #8907 from deepseek-harness/feat/session-log-batch-records
3b1c29ece0|2026-11-23|Merge pull request #8566 from deepseek-harness/feat/liveshare-browser-login
689b8cd418|2026-11-22|Merge pull request #8915 from deepseek-harness/session/fold-run-results-on-commit
9fa57698cf|2026-11-19|Revert "fix(llm): keep a cancelled Files upload from ending the runtime"
d55b531176|2026-11-18|Revert "fix(connection): announce the launch URL a surface without a browser credential needs"
ad28474489|2026-11-13|im-adapter-lark: stream resource downloads and sanitize mention ids
84cb158e03|2026-11-12|im-bundle: give every platform request a transport deadline
0089c836e7|2026-11-12|im-adapter-lark: never mention everyone for a user mention
2a934845d1|2026-11-12|im-markdown: keep line breaks beside inline formatting, read the everyone id as @all
c8b6939d1c|2026-11-12|im-bundle: record the platform deadline in the composition snapshot
079359a416|2026-11-06|im-adapter-qq: re-record the corpus goldens for the form case
e941154719|2026-11-05|im-adapter-qq: keep the button label fallback total over the submit variant
4764d603d3|2026-11-05|im-adapter-lark: a multi-select is reported only by its form's submit
8684ca03ca|2026-11-04|im-core: refuse a send over the mode's hard limits before any request
54ac73cac1|2026-11-04|im-adapter-lark: keep a blank button label blank instead of showing its action id
e6c912dea1|2026-11-04|im-adapter-lark: let a click listener defer its answer past intake
40ff0eb89a|2026-11-04|im-core: rebuild a message handle from its platform id
2649a40a17|2026-11-04|im-adapter-lark: carry Lark button size, width, icon and confirm
99d119261d|2026-11-04|im-adapter-lark: answer card callbacks with a toast
b350c80c50|2026-11-03|im-markdown: contribute the markdown element instead of a core service
211e532ab6|2026-11-03|im-markdown: expand <markdown> in the render engine and settle it for append streams
bc0bdac98b|2026-11-02|im-adapter-lark: serialize card text with the mdast writer
```
