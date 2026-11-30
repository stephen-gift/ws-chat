# WS Chat — end-to-end flow

Three views of the same system:

1. **Architecture**: every component and the data that moves between them (numbered in order).
2. **Sequence**: the same journey over time: sign in → join a room → chat → leave.
3. **Data model**: what lives in MongoDB Atlas.

Colour key: 🟦 browser · ⬛ Vercel · 🔵 Google · 🟪 Pusher · 🟩 MongoDB.
Arrow key: **solid** = request, **dotted** = response / callback, **thick** = realtime broadcast.

## 1. Architecture and data movement

```mermaid
%%{init: {"flowchart": {"curve": "basis", "nodeSpacing": 45, "rankSpacing": 80, "padding": 12}} }%%
flowchart TB
  %% ================= Layer 1 · Browser =================
  subgraph B["🖥️  BROWSER · Next.js client"]
    direction LR
    U(["👤 User"])
    L["<b>Lobby</b><br/>Continue with Google<br/>pick or create a room"]
    C["<b>ChatRoom</b><br/>history · live messages<br/>typing · members"]
    PJ["<b>pusher-js</b><br/>WebSocket client"]
    U --> L
    C <--> PJ
  end

  %% ================= Layer 2 · Vercel =================
  subgraph V["▲  VERCEL · serverless functions"]
    direction LR
    NV["⚙️ <b>middleware.ts</b> guards /room/*<br/>every route: getSessionUser()<br/>+ one pooled MongoClient"]
    AA["<b>/api/auth/*</b><br/>Better Auth"]
    RA["<b>/api/rooms</b><br/>active rooms + counts"]
    PA["<b>/api/pusher/auth</b><br/>sign presence member"]
    MA["<b>/api/messages</b><br/>GET history · POST send"]
  end

  %% ================= Layer 3 · Services =================
  subgraph GG["🔐  GOOGLE"]
    GO["<b>OAuth 2.0</b><br/>consent · profile · photo"]
  end
  subgraph PP["📡  PUSHER CHANNELS"]
    PC["<b>presence-room-{slug}</b><br/>members · message<br/>client-typing"]
  end
  subgraph MM["🍃  MONGODB ATLAS"]
    direction LR
    DU[("<b>auth collections</b><br/>user · account<br/>session · verification")]
    DM[("<b>messages</b><br/>room_sentAt<br/>userId_sentAt")]
  end

  %% ---------- 1 · Sign in ----------
  L -- "① sign in" --> AA
  AA -- "② redirect" --> GO
  GO -. "③ callback + code" .-> AA
  AA -- "④ upsert user<br/>create session" --> DU
  AA -. "⑤ session cookie" .-> L

  %% ---------- 2 · Join a room ----------
  L -- "⑥ enter room" --> C
  C -- "⑦ GET history" --> MA
  MA -- "⑧ find · 50 per page" --> DM
  PJ -- "⑨ socket_id + cookie" --> PA
  PA -. "⑩ signed member" .-> PJ
  PJ -- "⑪ subscribe" --> PC

  %% ---------- 3 · Send a message ----------
  C -- "⑫ POST room + text" --> MA
  MA -- "⑬ insertOne" --> DM
  MA -- "⑭ trigger message" --> PC
  PC == "⑮ broadcast to all members" ==> PJ

  %% ---------- Supporting ----------
  PJ -. "typing" .-> PC
  L -. "poll 10 s" .-> RA
  RA -. "GET /channels" .-> PC
  MA -. "session lookup<br/>on cache miss" .-> DU

  %% ================= Styling =================
  classDef browser fill:#EEF2FF,stroke:#4F46E5,stroke-width:2px,color:#1E1B4B
  classDef vercel  fill:#FFFFFF,stroke:#18181B,stroke-width:2px,color:#18181B
  classDef google  fill:#E8F0FE,stroke:#4285F4,stroke-width:2px,color:#0B2E6B
  classDef pusher  fill:#F3E8FF,stroke:#9333EA,stroke-width:2px,color:#3B0764
  classDef mongo   fill:#E3FCEF,stroke:#00684A,stroke-width:2px,color:#00301F
  classDef user    fill:#4F46E5,stroke:#312E81,stroke-width:2px,color:#FFFFFF
  classDef note    fill:#FEF9C3,stroke:#CA8A04,stroke-width:1px,stroke-dasharray:3 3,color:#422006

  class L,C,PJ browser
  class U user
  class AA,RA,PA,MA vercel
  class NV note
  class GO google
  class PC pusher
  class DU,DM mongo

  style B  fill:#F8FAFF,stroke:#6366F1,stroke-width:2px,stroke-dasharray:6 4,color:#312E81
  style V  fill:#F4F4F5,stroke:#27272A,stroke-width:2px,stroke-dasharray:6 4,color:#18181B
  style GG fill:#F5F9FF,stroke:#4285F4,stroke-width:2px,stroke-dasharray:6 4,color:#0B2E6B
  style PP fill:#FAF5FF,stroke:#9333EA,stroke-width:2px,stroke-dasharray:6 4,color:#3B0764
  style MM fill:#F2FFF8,stroke:#00684A,stroke-width:2px,stroke-dasharray:6 4,color:#00301F

  %% Colour the arrows by the service they talk to
  %% 0 U→L · 1 C↔PJ · 2 ① · 3 ② · 4 ③ · 5 ④ · 6 ⑤ · 7 ⑥ · 8 ⑦ · 9 ⑧ · 10 ⑨ · 11 ⑩
  %% 12 ⑪ · 13 ⑫ · 14 ⑬ · 15 ⑭ · 16 ⑮ · 17 typing · 18 poll · 19 /channels · 20 session lookup
  linkStyle 2,3,4,6 stroke:#4285F4,stroke-width:2px
  linkStyle 5,9,14,20 stroke:#00684A,stroke-width:2px
  linkStyle 10,11,12,15,17,19 stroke:#9333EA,stroke-width:2px
  linkStyle 16 stroke:#9333EA,stroke-width:4px
  linkStyle 7,8,13,18 stroke:#4F46E5,stroke-width:2px
```

## 2. Sequence: sign in → join → chat → leave

```mermaid
sequenceDiagram
  autonumber
  actor U as 👤 User
  participant B as 🖥️ Browser
  participant V as ▲ Vercel API
  participant G as 🔐 Google
  participant P as 📡 Pusher
  participant DB as 🍃 MongoDB Atlas
  participant O as 👥 Other members

  rect rgba(66, 133, 244, 0.12)
    Note over U,O: 1 · Sign in with Google
    U->>B: Click "Continue with Google"
    B->>V: POST /api/auth/sign-in/social
    V-->>B: Google authorize URL (client_id, scope, state)
    B->>G: Redirect to Google consent
    G-->>B: Redirect to /api/auth/callback/google?code=…
    B->>V: GET callback with code
    V->>G: Exchange code for tokens
    G-->>V: Profile: name, email, picture
    V->>DB: Upsert user + account, insert session
    V-->>B: Set-Cookie session (+ 5-min cookie cache), redirect to /auth/continue
    B->>V: GET /api/me
    V->>DB: Session (fresh) → user role
    V-->>B: Profile {role, permissions, home}
    alt role = admin
      B->>B: Route to /admin (admin screens)
    else role = user
      B->>B: Route to / (lobby) or the page originally requested
    end
  end

  rect rgba(147, 51, 234, 0.10)
    Note over U,O: 2 · Join room "general"
    B->>V: GET /room/general
    Note right of V: middleware.ts sees the session cookie
    par Load history
      B->>V: GET /api/messages?room=general
      V->>V: getSessionUser() from cookie cache
      V->>DB: find room, sort sentAt desc, limit 51
      DB-->>V: up to 51 documents
      V-->>B: 50 messages (oldest first) + hasMore
    and Join presence
      B->>V: POST /api/pusher/auth (socket_id + cookie)
      V-->>B: Signed member {id, name, image} from session
      B->>P: Subscribe presence-room-general
      P-->>B: subscription_succeeded + member list
      P-)O: member_added (Stephen joined)
    end
  end

  rect rgba(0, 104, 74, 0.10)
    Note over U,O: 3 · Chat
    U->>B: Types…
    B-)P: client-typing (max 1 per 1.5 s)
    P-)O: client-typing + metadata.user_id
    U->>B: Press Enter
    B->>V: POST /api/messages {room, text}
    V->>V: Sender = session user (body ids ignored)
    V->>DB: insertOne {room, userId, name, image, text, sentAt}
    alt Save failed
      DB--xV: error / timeout
      V-->>B: 503 — nothing is broadcast
    else Saved
      DB-->>V: ok
      V->>P: trigger "message" on presence-room-general
      P-)B: message
      P-)O: message
      V-->>B: 201 Created
    end
  end

  rect rgba(244, 63, 94, 0.08)
    Note over U,O: 4 · Leave
    U->>B: Close tab / go back
    B--xP: Unsubscribe / socket closed
    P-)O: member_removed (Stephen left)
  end
```

## 3. Data model (MongoDB Atlas · database `ws-chat`)

```mermaid
erDiagram
  USER ||--o{ ACCOUNT : "signs in with"
  USER ||--o{ SESSION : "has"
  USER ||--o{ MESSAGE : "sends"
  ROOM ||--o{ MESSAGE : "contains"
  USER ||--o{ AUDIT_LOG : "admin performs"

  USER {
    ObjectId _id PK
    string name
    string email UK "user_email_uidx"
    bool emailVerified
    string image "Google photo URL"
    string role "user or admin"
    bool banned
    string banReason
    date createdAt
    date updatedAt
  }
  ACCOUNT {
    ObjectId _id PK
    ObjectId userId FK "account_userId_idx"
    string providerId "google"
    string accountId "Google sub"
    string scope "email profile openid"
    string accessToken "server only"
    date createdAt
  }
  SESSION {
    ObjectId _id PK
    ObjectId userId FK "session_userId_idx"
    string token UK "session_token_uidx"
    date expiresAt "30 days"
    string ipAddress
    string userAgent
  }
  ROOM {
    string _id PK "slug"
    bool locked
    object lockedBy "admin id + name"
    date lockedAt
    date clearedAt
  }
  AUDIT_LOG {
    ObjectId _id PK
    date at "index at"
    object actor "admin id + name"
    string action "user.ban, message.delete, ..."
    object target "type, id, label"
    object details
  }
  MESSAGE {
    string _id PK "UUID"
    string room "room_sentAt"
    string userId FK "userId_sentAt"
    string name "snapshot at send time"
    string image "snapshot at send time"
    string text "1 to 1000 chars"
    date sentAt
    date deletedAt "null unless soft-deleted"
    object deletedBy "admin id + name"
    string deleteReason
  }
```

`verification` (short-lived OAuth state) is omitted; Better Auth creates and expires it during sign-in.
