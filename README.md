# NearChat

A proximity-based chat application that lets users discover and message people nearby. Built with Node.js, Express, Socket.IO, and Capacitor for cross-platform mobile support.

## Features

- **OTP-based Registration** — Secure mobile number verification with 6-digit OTP
- **Proximity Discovery** — Find users within a 50km radius using geolocation
- **Real-time Messaging** — Instant messaging powered by Socket.IO
- **User Profiles** — Customizable display names with auto-generated avatar colors
- **Cross-platform** — Web app + Android native app via Capacitor
- **PWA Support** — Installable as a Progressive Web App

## Tech Stack

- **Backend**: Node.js, Express, Socket.IO
- **Authentication**: JWT tokens, bcryptjs for password hashing
- **Database**: JSON file-based storage (no external DB required)
- **Mobile**: Capacitor for Android builds
- **Deployment**: Vercel, Railway, or Heroku ready

## Prerequisites

- Node.js >= 18.0.0
- npm or yarn
- Android Studio (for Android builds)

## Installation

1. **Clone the repository**
   ```bash
   git clone <repository-url>
   cd nearchat
   ```

2. **Install dependencies**
   ```bash
   npm install
   ```

3. **Start the server**
   ```bash
   npm start
   ```

4. **Open in browser**
   ```
   http://localhost:3000
   ```

## Project Structure

```
nearchat/
├── server.js           # Express server with REST API & Socket.IO
├── db.js               # JSON file database layer
├── data.json           # Persistent data storage
├── package.json        # Node.js dependencies
├── public/             # Frontend static files
│   ├── index.html      # Main HTML file
│   ├── app.js          # Client-side JavaScript
│   ├── styles.css      # Styling
│   └── manifest.json   # PWA manifest
├── android/            # Capacitor Android project
├── capacitor.config.json
├── vercel.json         # Vercel deployment config
└── Procfile            # Heroku/Railway deployment
```

## API Endpoints

### Authentication

| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/api/auth/send-otp` | Send OTP to mobile number |
| POST | `/api/auth/verify-otp` | Verify OTP and get token |
| POST | `/api/auth/login` | Login with username/password |

### Users

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/users/nearby` | Get users within 50km radius |
| GET | `/api/users/profile` | Get current user profile |
| PUT | `/api/users/profile` | Update user profile |
| PUT | `/api/users/location` | Update user location |

### Messages

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/conversations` | Get all conversations |
| GET | `/api/messages/:userId` | Get messages with a user |
| POST | `/api/messages` | Send a message |

## Socket.IO Events

| Event | Direction | Description |
|-------|-----------|-------------|
| `join` | Client → Server | Join with user ID |
| `typing` | Client → Server | Notify typing status |
| `private_message` | Both | Send/receive private messages |
| `user_typing` | Server → Client | User typing notification |

## Environment Variables

For production, configure these values:

```bash
PORT=3000                    # Server port
JWT_SECRET=your_secret_key   # JWT signing secret (change in production!)
```

## Android Build

1. **Sync Capacitor**
   ```bash
   npx cap sync android
   ```

2. **Open in Android Studio**
   ```bash
   npx cap open android
   ```

3. **Build APK**
   - In Android Studio: Build → Build Bundle(s) / APK(s) → Build APK(s)

## Deployment

### Vercel
```bash
vercel deploy
```

### Railway
Connect your GitHub repository to Railway — it will auto-detect the `Procfile`.

### Heroku
```bash
heroku create
git push heroku main
```

## Demo Mode

In development, the OTP is displayed in a notification for testing purposes. **Remove this in production** by modifying the `/api/auth/send-otp` endpoint in `server.js`.

## Configuration

Key settings in `server.js`:
- `NEARBY_RADIUS_KM` — Discovery radius (default: 50km)
- `OTP_EXPIRY_MINUTES` — OTP validity period (default: 5 minutes)
- `JWT_SECRET` — Token signing key (change for production)

## License

MIT
