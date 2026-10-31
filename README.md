# GoChat Frontend

This repository contains the browser frontend for goChat. It is a React single-page application built with Vite. The frontend provides a landing page, account registration and login forms, and a protected chat interface. HTTP requests and a WebSocket connection are made to a separately configured API; no backend implementation is included in this repository.

## Technology and runtime

- React 19 renders the interface.
- React Router maps browser paths to page components.
- Vite runs the development server and creates the production bundle. Its configuration enables the React and Tailwind CSS Vite plugins.
- Tailwind CSS supplies utility styling; global styles and font imports are in `src/index.css`.
- Axios performs HTTP requests. `src/main.jsx` sets `axios.defaults.withCredentials = true`.
- `react-toastify` displays success and error notifications. `react-icons` supplies the send and logout icons; `lucide-react` is listed as a dependency but is not imported by the source files.

The HTML document in `index.html` provides the `root` element and loads `src/main.jsx`. That entry point imports the global stylesheet, creates the React root, and wraps `App` in `BrowserRouter`.

## Routes and page flows

| Path | Page | Behavior in the frontend |
| --- | --- | --- |
| `/` | `LandingPage` | Shows the goChat introduction and links to login, signup, and chat. The conversation preview uses the static contacts in `src/data/contacts.js`. |
| `/login` | `LoginPage` | Validates a username, posts credentials to the API, and navigates to `/chat` on success. On mount it also requests login status and navigates to `/chat` when the response has `isLogin` set. |
| `/signup` | `RegisterPage` | Checks username availability, submits registration, then posts the same credentials to login and navigates to `/chat` on success. On mount it also checks login status. |
| `/chat` | `ChatPage` inside `ProtectedRoute` | Checks login status before rendering chat. While checking, it shows a loader; if the response does not indicate login, it redirects to `/login`. |
| Any unmatched path | Redirect | `App` redirects to `/`. |

`App` mounts a top-right `ToastContainer` for notifications. Login and registration share the visual `AuthShell`, which supplies a home link and a decorative side panel on larger screens.

## Application structure

```text
index.html                  HTML document and React mount point
vite.config.js              Vite, React, and Tailwind plugin configuration
vercel.json                 Rewrites paths to index.html for client-side routing
src/
  main.jsx                  React root, BrowserRouter, Axios credential default
  App.jsx                   Route table and toast container
  index.css                 Tailwind import, theme fonts, global base styles
  pages/
    LandingPage.jsx          Landing page and static conversation preview
    LoginPage.jsx            Login form and login-status check
    RegisterPage.jsx         Registration form and availability check
    ChatPage.jsx             Conversation list, history, WebSocket, message UI
  components/
    ProtectedRoute.jsx       Login-status gate for /chat
    AddContactModal.jsx      Debounced user search and contact selection UI
    AuthShell.jsx            Shared login and registration layout
    Avatar.jsx               Initials avatar and optional online marker
    Brand.jsx                Linked GoChat logo
    Icon.jsx                 Small inline SVG icon set
    Loader.jsx               Full-screen or contained loading overlay
  data/contacts.js           Static contacts used by the landing preview
  services/authApi.js        Axios helper module (not imported by the current app)
  assets/                    Logos, hero image, and React asset
public/                      Public SVG icons
```

## Configuration and API calls

The frontend reads `import.meta.env.VITE_API_BASE_URL` in the login, registration, protected-route, and chat modules. Set this Vite environment variable to the base URL expected by the backend. The code does not define a default URL. Vite exposes `VITE_` variables to frontend code, so this value is part of the client bundle.

Axios is configured to include credentials globally, and the protected route also explicitly requests credentials for its login-status check. The frontend therefore makes credentialed requests; the backend must be configured to accept the frontend origin and the credential mechanism it uses. The code does not specify the backend's storage or session implementation.

The HTTP paths and payloads used by the current UI are:

| Request | Purpose and frontend expectation |
| --- | --- |
| `GET /LoginStatus` | Login page, registration page, and `ProtectedRoute` check `response.data.isLogin`. |
| `POST /login` | Sends `{ username, password }`. Login success leads to `/chat`; registration calls this after a successful register request. |
| `POST /checkavailable` | Sends `{ username }`; registration reads `response.data.available`. |
| `POST /register` | Sends `{ username, email, password }`. |
| `POST /users/search` | Sends `{ username }`; the add-contact UI accepts either an array in the response body or an object with a `users` array. |
| `GET /conversations` | Chat expects a list with `contact_id`, `last_message`, `last_time`, and optionally `unread` fields. |
| `GET /messages?contact=…&page=…` | Chat expects `response.data.messages` and `response.data.pagination.has_more`; message records are read using `id`, `sender_id`, `msg`, and `timestamp`. |
| `GET /Logout` | Called when the user chooses the logout icon; success navigates to `/login`. |

These describe only the frontend's requests and the fields it reads. Server-side validation, persistence, response behavior beyond those reads, and deployment configuration for the API are not present in this repository.

## Chat workflow

1. After `ProtectedRoute` confirms login, `ChatPage` opens a WebSocket at `${WS_URL}/ws`. `WS_URL` is derived from `VITE_API_BASE_URL` by replacing the initial `http` with `ws` (`https` becomes `wss`). The socket sends JSON messages shaped as `{ msg, receiver_id }`.
2. The page fetches `/conversations` and turns each result into a sidebar item. A `GoIntellisense` conversation is initialized in the frontend; the page retains it when it is not included in the fetched list.
3. Selecting a conversation requests its first `/messages` page. API records are converted into UI messages, combined with locally cached live messages, and sorted by timestamp. The cache is held in a component ref and is not browser storage.
4. Scrolling to the top requests the next page while `pagination.has_more` is true. When earlier messages are inserted, the UI adjusts scroll position to keep the viewport near the same messages.
5. Sending a non-empty draft over an open WebSocket immediately adds a local message to the conversation view. Incoming WebSocket data is parsed for sender, message text, and timestamp; the contact preview and unread count are updated, and the message is added to that sender's in-memory message cache.
6. For the `GoIntellisense` conversation, the UI shows a temporary waiting message after sending and disables further sends until a response replaces that message.
7. The add-contact dialog debounces username searches by 350 ms and calls `/users/search`. Selecting a result adds it to the current client-side contact list and opens that conversation. The code shown does not make a separate add-contact persistence request.
8. Choosing the logout icon calls `/Logout` and navigates to `/login` when the request succeeds.

The WebSocket is opened when `ChatPage` mounts and closed during component cleanup. The frontend logs socket errors and closure; it does not implement a reconnect loop.

## Account form details

Usernames are checked in the browser against `^[a-z0-9_]{3,20}$` (3–20 lowercase letters, digits, or underscores). Registration waits 600 ms after a valid username change before initiating the availability request; the helper adds a further 500 ms wait. Availability is checked again before registration is submitted. The username availability endpoint response is compared to the string `"true"` when setting the displayed available state, while the submit-time check uses a truthiness check on `available`.

The login form requires username and password fields and uses the same username pattern. On successful login, it stores the username under `gochat-current-user` in `localStorage`. Registration requires email and a password field with an HTML minimum length of eight; login's password field has an HTML minimum length of five. These client-side constraints do not establish the server's validation rules.

## Local development and scripts

Use a Node.js/npm environment compatible with the installed Vite version, install dependencies, and set `VITE_API_BASE_URL` before running flows that call the API.

```sh
npm install
npm run dev
```

Available scripts from `package.json`:

- `npm run dev` starts the Vite development server.
- `npm run build` creates the production bundle with Vite.
- `npm run preview` serves the built bundle locally through Vite.
- `npm run lint` runs ESLint over the project.

`vercel.json` rewrites all request paths to `/index.html`, allowing the client router to handle direct navigation to frontend routes when deployed with that rewrite configuration.
