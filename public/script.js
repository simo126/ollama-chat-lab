const form = document.getElementById("msgForm");
const chat = document.getElementById("chat");
const modelSelect = document.getElementById("modelSelect");
const conversationsEl = document.getElementById("conversations");
const newChatBtn = document.getElementById("newChatBtn");

let selectedModel = "gemma2:9b";
let conversations = [];
let currentConversationId = null;
let ws = null;
let authToken = localStorage.getItem("authToken");
let currentUsername = null;

// Extract username from JWT token
function getUsernameFromToken(token) {
  if (!token) return null;
  try {
    const payload = JSON.parse(atob(token.split(".")[1]));
    return payload.username;
  } catch (e) {
    return null;
  }
}

// Load conversations for current user
function loadUserConversations() {
  if (!currentUsername) return;
  const key = `conversations_${currentUsername}`;
  conversations = JSON.parse(localStorage.getItem(key)) || [];
}

// Initialize user
if (authToken) {
  currentUsername = getUsernameFromToken(authToken);
  loadUserConversations();
}

// Check if user is authenticated
if (!authToken) {
  showLogin();
}

// Show login modal
function showLogin() {
  const loginHTML = `
    <div class="login-overlay">
      <div class="login-modal">
        <h2>Welcome Back</h2>
        <form id="loginForm">
          <input type="text" id="username" placeholder="Username" required />
          <input type="password" id="password" placeholder="Password" required />
          <button type="submit">Login</button>
          <p class="login-hint">Default: admin / admin</p>
          <p class="auth-switch">Don't have an account? <a href="#" id="showSignup">Sign Up</a></p>
        </form>
        <div id="loginError" class="error-message"></div>
      </div>
    </div>
  `;

  document.body.insertAdjacentHTML("beforeend", loginHTML);

  document.getElementById("loginForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const username = document.getElementById("username").value;
    const password = document.getElementById("password").value;

    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
      });

      if (response.ok) {
        const data = await response.json();
        authToken = data.token;
        localStorage.setItem("authToken", authToken);
        currentUsername = getUsernameFromToken(authToken);
        loadUserConversations();
        document.querySelector(".login-overlay").remove();
        connectWebSocket();
        loadModels();

        // Initialize conversations for new login
        if (conversations.length === 0) {
          createNewConversation();
        } else {
          loadConversation(conversations[0].id);
        }
        renderConversations();
      } else {
        document.getElementById("loginError").textContent =
          "Invalid credentials";
      }
    } catch (err) {
      document.getElementById("loginError").textContent =
        "Login failed: " + err.message;
    }
  });

  document.getElementById("showSignup").addEventListener("click", (e) => {
    e.preventDefault();
    document.querySelector(".login-overlay").remove();
    showSignup();
  });
}

// Show signup modal
function showSignup() {
  const signupHTML = `
    <div class="login-overlay">
      <div class="login-modal">
        <h2>Create Account</h2>
        <form id="signupForm">
          <input type="text" id="signupUsername" placeholder="Username (min 3 characters)" required />
          <input type="password" id="signupPassword" placeholder="Password (min 6 characters)" required />
          <input type="password" id="signupConfirmPassword" placeholder="Confirm Password" required />
          <button type="submit">Sign Up</button>
          <p class="auth-switch">Already have an account? <a href="#" id="showLogin">Login</a></p>
        </form>
        <div id="signupError" class="error-message"></div>
      </div>
    </div>
  `;

  document.body.insertAdjacentHTML("beforeend", signupHTML);

  document
    .getElementById("signupForm")
    .addEventListener("submit", async (e) => {
      e.preventDefault();
      const username = document.getElementById("signupUsername").value;
      const password = document.getElementById("signupPassword").value;
      const confirmPassword = document.getElementById(
        "signupConfirmPassword"
      ).value;

      if (password !== confirmPassword) {
        document.getElementById("signupError").textContent =
          "Passwords do not match";
        return;
      }

      try {
        const response = await fetch("/api/auth/signup", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ username, password }),
        });

        const data = await response.json();

        if (response.ok) {
          authToken = data.token;
          localStorage.setItem("authToken", authToken);
          currentUsername = getUsernameFromToken(authToken);
          loadUserConversations();
          document.querySelector(".login-overlay").remove();
          connectWebSocket();
          loadModels();

          // Initialize conversations for new signup
          if (conversations.length === 0) {
            createNewConversation();
          } else {
            loadConversation(conversations[0].id);
          }
          renderConversations();
        } else {
          document.getElementById("signupError").textContent = data.error;
        }
      } catch (err) {
        document.getElementById("signupError").textContent =
          "Signup failed: " + err.message;
      }
    });

  document.getElementById("showLogin").addEventListener("click", (e) => {
    e.preventDefault();
    document.querySelector(".login-overlay").remove();
    showLogin();
  });
}

// Sign out function
function signOut() {
  authToken = null;
  currentUsername = null;
  localStorage.removeItem("authToken");
  if (ws) {
    ws.close();
    ws = null;
  }
  conversations = [];
  location.reload();
}

// Show rate limit modal
function showRateLimitModal(message, remainingTime) {
  // Remove existing modal if any
  const existing = document.querySelector(".rate-limit-overlay");
  if (existing) existing.remove();

  const modalHTML = `
    <div class="rate-limit-overlay">
      <div class="rate-limit-modal">
        <div class="rate-limit-icon">⚠️</div>
        <h2>Rate Limit Exceeded</h2>
        <p>${message}</p>
        ${
          remainingTime
            ? `<p class="rate-limit-timer">Try again in: <span id="countdown">${remainingTime}s</span></p>`
            : ""
        }
        <button id="closeRateLimit" class="rate-limit-btn">I Understand</button>
      </div>
    </div>
  `;

  document.body.insertAdjacentHTML("beforeend", modalHTML);

  // Countdown timer
  if (remainingTime) {
    let timeLeft = remainingTime;
    const countdownEl = document.getElementById("countdown");
    const interval = setInterval(() => {
      timeLeft--;
      if (countdownEl) countdownEl.textContent = timeLeft + "s";
      if (timeLeft <= 0) {
        clearInterval(interval);
        const modal = document.querySelector(".rate-limit-overlay");
        if (modal) modal.remove();
      }
    }, 1000);
  }

  document.getElementById("closeRateLimit").addEventListener("click", () => {
    document.querySelector(".rate-limit-overlay").remove();
  });
}

// Initialize WebSocket connection
function connectWebSocket() {
  if (!authToken) return;

  const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
  ws = new WebSocket(`${protocol}//${window.location.host}`);

  ws.onopen = () => {
    console.log("WebSocket connected");
  };

  ws.onerror = (error) => {
    console.error("WebSocket error:", error);
  };

  ws.onclose = () => {
    console.log("WebSocket disconnected. Reconnecting...");
    setTimeout(connectWebSocket, 3000);
  };
}

if (authToken) {
  connectWebSocket();
}

// Save conversations to localStorage (user-specific)
function saveConversations() {
  if (!currentUsername) return;
  const key = `conversations_${currentUsername}`;
  localStorage.setItem(key, JSON.stringify(conversations));
}

// Create a new conversation
function createNewConversation() {
  const id = Date.now().toString();
  const conversation = {
    id,
    title: "New Chat",
    messages: [],
    createdAt: new Date().toISOString(),
  };
  conversations.unshift(conversation);
  saveConversations();
  loadConversation(id);
  renderConversations();
}

// Load a conversation
function loadConversation(id) {
  currentConversationId = id;
  const conversation = conversations.find((c) => c.id === id);
  if (!conversation) return;

  // Clear chat
  chat.innerHTML = "";

  // Render messages
  if (conversation.messages.length === 0) {
    chat.innerHTML = `
      <div class="empty-state">
        <svg width="64" height="64" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
          <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
        </svg>
        <h2>Start a conversation</h2>
        <p>Ask anything and get instant responses from your local AI model</p>
      </div>
    `;
  } else {
    conversation.messages.forEach((msg) => {
      addBubble(msg.content, msg.role);
    });
  }

  renderConversations();
}

// Render conversation list
function renderConversations() {
  conversationsEl.innerHTML = "";
  conversations.forEach((conv) => {
    const item = document.createElement("div");
    item.className = `conversation-item ${
      conv.id === currentConversationId ? "active" : ""
    }`;
    item.innerHTML = `
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
        <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
      </svg>
      <span class="conversation-title">${conv.title}</span>
    `;
    item.onclick = () => loadConversation(conv.id);
    conversationsEl.appendChild(item);
  });
}

// Update conversation title based on first message
function updateConversationTitle(id, firstMessage) {
  const conversation = conversations.find((c) => c.id === id);
  if (conversation && conversation.title === "New Chat") {
    conversation.title =
      firstMessage.slice(0, 30) + (firstMessage.length > 30 ? "..." : "");
    saveConversations();
    renderConversations();
  }
}

// Initialize (only if already authenticated)
if (authToken && currentUsername) {
  if (conversations.length === 0) {
    createNewConversation();
  } else {
    loadConversation(conversations[0].id);
  }
  renderConversations();
}

newChatBtn.addEventListener("click", createNewConversation);

// Load available models
async function loadModels() {
  if (!authToken) return;

  try {
    const response = await fetch("/api/models", {
      headers: {
        Authorization: `Bearer ${authToken}`,
      },
    });

    if (response.status === 429) {
      showRateLimitModal(
        "Too many requests. Please wait before trying again.",
        60
      );
      return;
    }

    if (response.status === 401 || response.status === 403) {
      localStorage.removeItem("authToken");
      showLogin();
      return;
    }

    const data = await response.json();

    modelSelect.innerHTML = "";

    if (data.models && data.models.length > 0) {
      data.models.forEach((model) => {
        const option = document.createElement("option");
        option.value = model.name;
        option.textContent = model.name;
        if (model.name === "gemma2:9b") {
          option.selected = true;
        }
        modelSelect.appendChild(option);
      });
      selectedModel = modelSelect.value;
    } else {
      modelSelect.innerHTML = '<option value="gemma2:9b">gemma2:9b</option>';
    }
  } catch (err) {
    console.error("Failed to load models:", err);
    modelSelect.innerHTML = '<option value="gemma2:9b">gemma2:9b</option>';
  }
}

modelSelect.addEventListener("change", (e) => {
  selectedModel = e.target.value;
});

if (authToken) {
  loadModels();
}

// Sign out button handler
const signOutBtn = document.getElementById("signOutBtn");
if (signOutBtn) {
  signOutBtn.addEventListener("click", () => {
    if (confirm("Are you sure you want to sign out?")) {
      signOut();
    }
  });
}

function addBubble(text, cls = "user", save = false) {
  const el = document.createElement("div");
  el.className = "bubble " + cls;
  el.innerText = text;
  chat.appendChild(el);

  // Save message to current conversation
  if (save && currentConversationId) {
    const conversation = conversations.find(
      (c) => c.id === currentConversationId
    );
    if (conversation) {
      conversation.messages.push({
        role: cls,
        content: text,
      });
      saveConversations();

      // Update title on first user message
      if (cls === "user" && conversation.messages.length === 1) {
        updateConversationTitle(currentConversationId, text);
      }
    }
  }

  return el;
}

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  const input = document.getElementById("msg");
  const text = input.value.trim();
  if (!text) return;

  // Remove empty state on first message
  const emptyState = chat.querySelector(".empty-state");
  if (emptyState) {
    emptyState.remove();
  }

  input.value = "";
  addBubble(text, "user", true);

  const assistantBubble = addBubble("", "assistant", false);

  // Send message via WebSocket
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify({ message: text, model: selectedModel }));

    // Handle WebSocket messages
    const messageHandler = (event) => {
      try {
        const data = JSON.parse(event.data);

        if (data.error) {
          // Check if it's a rate limit error
          if (
            data.error.includes("Rate limit") ||
            data.error.includes("rate limit")
          ) {
            showRateLimitModal(
              "You're sending messages too quickly. Please slow down.",
              60
            );
            assistantBubble.innerText =
              "⚠️ Rate limit exceeded. Please wait a moment.";
          } else {
            assistantBubble.innerText = "Error: " + data.error;
          }
          ws.removeEventListener("message", messageHandler);
          return;
        }

        if (data.response) {
          assistantBubble.innerText += data.response;
          chat.scrollTop = chat.scrollHeight;
        }

        if (data.done) {
          // Save assistant response
          if (currentConversationId && assistantBubble.innerText) {
            const conversation = conversations.find(
              (c) => c.id === currentConversationId
            );
            if (conversation) {
              conversation.messages.push({
                role: "assistant",
                content: assistantBubble.innerText,
              });
              saveConversations();
            }
          }
          ws.removeEventListener("message", messageHandler);
        }
      } catch (e) {
        console.error("Error parsing message:", e);
      }
    };

    ws.addEventListener("message", messageHandler);
  } else {
    assistantBubble.innerText =
      "WebSocket not connected. Please refresh the page.";
  }
});
