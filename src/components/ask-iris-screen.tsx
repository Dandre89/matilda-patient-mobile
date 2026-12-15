// Ask Iris -- the full-page drawer screen. All real chat logic (send/
// receive, {{LINK}} buttons, formatting, Voice Chat) lives in the
// shared coach-chat-panel.tsx now (factored out 2026-12-15 so the
// floating Ask Iris FAB popup can reuse the exact same chat, same as
// the web app's MyCoach.tsx / AskIrisFab.tsx both rendering
// CoachChatPanel.tsx). This file just renders it full-screen.

import React from 'react';
import CoachChatPanel from './coach-chat-panel';

export default function AskIrisScreen({ navigation }: any) {
  return <CoachChatPanel navigation={navigation} />;
}
