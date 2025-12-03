# Ollama Chat Lab

A modern, real-time chat application powered by Ollama with WebSocket support.

## Features

- 🚀 Real-time streaming with WebSockets
- 💬 Conversation history with localStorage
- 🎨 Modern, beautiful UI
- 🔒 Authentication & Rate Limiting
- 🤖 Multiple model support
- 📱 Responsive design

## Prerequisites

- Node.js 18+
- Ollama running locally (http://localhost:11434)
- An Ollama model installed (e.g., `gemma2:9b`)

## Installation

1. Clone the repository
2. Install dependencies:

   ```bash
   npm install
   ```

3. Create `.env` file from `.env.example`:

   ```bash
   cp .env.example .env
   ```

4. **IMPORTANT**: Update `.env` with secure values:
   ```env
   JWT_SECRET=your-very-secure-random-string-here
   API_KEY=your-secure-api-key-here
   ```

## Running the Application

### Development

```bash
npm start
```

### Production

```bash
NODE_ENV=production npm start
```

The server will start on `http://localhost:3000`

## Authentication

### Login Endpoint

```bash
POST /api/auth/login
Content-Type: application/json

{
  "username": "admin",
  "password": "admin"
}
```

**Note**: Change default credentials in production! Implement proper user management with a database.

### Using the Token

Once you receive a token, include it in requests:

```javascript
fetch("/api/models", {
  headers: {
    Authorization: "Bearer YOUR_TOKEN_HERE",
  },
});
```

## Rate Limiting

- **HTTP Endpoints**: 100 requests per 15 minutes per IP
- **WebSocket Messages**: 20 messages per minute per connection

Configure limits in `.env`:

```env
RATE_LIMIT_WINDOW_MS=900000
RATE_LIMIT_MAX_REQUESTS=100
```

## Security Considerations

### Before Production Deployment:

1. **Change Default Credentials**

   - Replace `admin/admin` with secure credentials
   - Implement proper password hashing with bcrypt
   - Use a database for user management

2. **Generate Secure Secrets**

   ```bash
   node -e "console.log(require('crypto').randomBytes(64).toString('hex'))"
   ```

   Use this for `JWT_SECRET` and `API_KEY`

3. **Enable HTTPS**

   - Use a reverse proxy (nginx, Apache)
   - Get SSL certificate (Let's Encrypt)

4. **Environment Variables**

   - Never commit `.env` to version control
   - Use environment-specific configurations

5. **Additional Security**
   - Implement IP whitelisting if needed
   - Add request logging
   - Monitor for suspicious activity
   - Consider adding CAPTCHA for public access

## API Endpoints

### Public

- `POST /api/auth/login` - Get JWT token

### Protected (requires JWT)

- `GET /api/models` - List available Ollama models
- `WebSocket /` - Real-time chat streaming

## Environment Variables

| Variable                  | Description                | Default                |
| ------------------------- | -------------------------- | ---------------------- |
| `JWT_SECRET`              | Secret for JWT signing     | (required)             |
| `API_KEY`                 | API key for authentication | (required)             |
| `PORT`                    | Server port                | 3000                   |
| `OLLAMA_URL`              | Ollama server URL          | http://127.0.0.1:11434 |
| `RATE_LIMIT_WINDOW_MS`    | Rate limit window          | 900000 (15 min)        |
| `RATE_LIMIT_MAX_REQUESTS` | Max requests per window    | 100                    |

## License

ISC
