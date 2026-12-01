# Forest-inspired focus rooms for MED26

## Findings

Forest's core loop is a focus session that grows a virtual tree while the user stays focused; leaving early can make the tree wither. The official site also describes focus statistics, group focus, app blocking, digital-wellbeing tools, seasonal events, and cross-platform history. Its current Plant Together flow creates a room, invites people with a code, synchronizes one shared tree, and treats a member giving up as a failure for the shared session.

The App Store description adds tree species and soundscapes, custom tags, weekly/monthly/yearly visual history, achievements/rewards, and co-planting with friends. MED26 will implement the web-compatible core: rooms, invitation codes, synchronized focus sessions, shared tree state, cooperative success/failure, personal history, and lightweight rewards. Native phone app blocking cannot be reproduced reliably inside a browser, so the web version will provide a strict in-page focus mode and clearly show the room/session state.

## Product translation

- Focus room: named room with owner, members, invite code, and public/private mode.
- Shared session: duration, synchronized server start/end timestamps, status, and selected tree species.
- Cooperative outcome: all members see the same growing tree; a deliberate give-up or expiry before completion marks the shared tree as withered.
- Invitations: shareable room code and join flow; membership is authenticated so student accounts remain attributable.
- Progress: personal focus minutes, completed sessions, withered sessions, and a visual garden/history.
- MED26 identity: Arabic RTL, medical-study tags, course/bank context optional, and no Forest trademarks or copied assets.

## Sources

1. https://forestapp.cc/ "Forest — The #1 Focus App for Time Well Spent"
2. https://apps.apple.com/us/app/forest-focus-for-productivity/id866450515 "Forest: Focus for Productivity — App Store"
