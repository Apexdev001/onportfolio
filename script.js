import { ethers } from "ethers"

const CONTRACT_ADDRESS = "0x1af1d23788755adc8c8933931500e5b78b4c35db"
const BASE_SEPOLIA_CHAIN_ID = "0x14a34"
const BASE_SEPOLIA_RPC = "https://sepolia.base.org"

const CONTRACT_ABI = [
  "function addAchievement(string memory _title, string memory _description) external",
  "function getAchievements(address _user) external view returns (tuple(string title, string description, uint256 timestamp)[])",
  "function getAchievementCount(address _user) external view returns (uint256)",
  "event AchievementAdded(address indexed user, string title, string description, uint256 timestamp)",
]

let provider
let signer
let contract
let userAddress
let achievements = []
let currentFilter = "all"

const elements = {
  connectWalletBtns: document.querySelectorAll(".connect-wallet-btn"),
  walletBtnTexts: document.querySelectorAll(".wallet-btn-text"),
  walletDisplay: document.getElementById("wallet-display"),
  networkWarning: document.getElementById("network-warning"),
  switchNetwork: document.getElementById("switch-network"),
  mainContent: document.getElementById("main-content"),
  userAchievements: document.getElementById("user-achievements"),
  achievementCount: document.getElementById("achievement-count"),
  achievementsContainer: document.getElementById("achievements-container"),
  loadingAchievements: document.getElementById("loading-achievements"),
  openModal: document.getElementById("open-modal"),
  closeModal: document.getElementById("close-modal"),
  cancelBtn: document.getElementById("cancel-btn"),
  achievementModal: document.getElementById("achievement-modal"),
  achievementForm: document.getElementById("achievement-form"),
  submitBtn: document.getElementById("submit-btn"),
  submitText: document.getElementById("submit-text"),
  notificationContainer: document.getElementById("notification-container"),
  learnMoreBtn: document.getElementById("learn-more-btn"),
  viewAchievementsBtn: document.getElementById("view-achievements-btn"),
  sharePortfolioBtn: document.getElementById("share-portfolio-btn"),
  lastActivity: document.getElementById("last-activity"),
  totalUsers: document.getElementById("total-users"),
  totalAchievementsGlobal: document.getElementById("total-achievements-global"),
  totalTransactions: document.getElementById("total-transactions"),
  filterBtns: document.querySelectorAll(".filter-btn"),
  // Connection Status Elements
  connectionStatus: document.getElementById("connection-status"),
  statusDot: document.getElementById("status-dot"),
  statusText: document.getElementById("status-text"),
  statusDetails: document.getElementById("status-details"),
  statusSubtext: document.getElementById("status-subtext"),
}

document.addEventListener("DOMContentLoaded", () => {
  console.log("DOM loaded, initializing dApp...")
  init()
})

async function init() {
  console.log("Initializing dApp...")

  // Initialize connection status
  updateConnectionStatus("connecting", "Initializing...", "Checking MetaMask")

  if (typeof window.ethereum !== "undefined") {
    console.log("MetaMask detected!")
    provider = new ethers.providers.Web3Provider(window.ethereum)

    window.ethereum.on("accountsChanged", handleAccountsChanged)
    window.ethereum.on("chainChanged", handleChainChanged)

    try {
      const accounts = await window.ethereum.request({ method: "eth_accounts" })
      if (accounts.length > 0) {
        console.log("Existing connection found, connecting...")
        updateConnectionStatus("connecting", "Connecting...", "Restoring session")
        await connectWallet()
      } else {
        console.log("No existing connection found")
        updateConnectionStatus("disconnected", "Disconnected", "Click to connect wallet")
        updateDisconnectedState()
      }
    } catch (error) {
      console.error("Error checking existing accounts:", error)
      updateConnectionStatus("error", "Connection Error", "Failed to check accounts")
      updateDisconnectedState()
    }
  } else {
    console.log("MetaMask not detected")
    updateConnectionStatus("no-metamask", "No MetaMask", "Install MetaMask to continue")
    showNotification("MetaMask is not installed. Please install MetaMask to use this dApp.", "error")
  }

  setupEventListeners()
  loadGlobalStats()
  startDynamicUpdates()
  startConnectionMonitoring() // Start real-time monitoring

  const savedWallet = sessionStorage.getItem("walletAddress")
  if (savedWallet && !userAddress) {
    const shortAddr = savedWallet.slice(0, 6) + "..." + savedWallet.slice(-4)
    elements.walletBtnTexts.forEach((el) => {
      if (el) el.textContent = shortAddr
    })
    if (elements.walletDisplay) elements.walletDisplay.textContent = shortAddr
  }
}

async function connectWallet() {
  try {
    console.log("Attempting to connect wallet...")
    updateConnectionStatus("connecting", "Connecting...", "Requesting access")
    showNotification("Connecting wallet...", "info")

    if (typeof window.ethereum === "undefined") {
      updateConnectionStatus("no-metamask", "No MetaMask", "Install from metamask.io")
      alert("MetaMask is not installed. Please install it from https://metamask.io/")
      return
    }

    provider = new ethers.providers.Web3Provider(window.ethereum)
    await provider.send("eth_requestAccounts", [])
    signer = provider.getSigner()
    userAddress = await signer.getAddress()

    console.log("✅ Connected address:", userAddress)
    updateConnectionStatus("connecting", "Verifying...", "Checking network")

    const network = await provider.getNetwork()
    console.log("Connected to network:", network.name, network.chainId)

    if (network.chainId !== Number.parseInt(BASE_SEPOLIA_CHAIN_ID, 16)) {
      console.log("Wrong network detected")
      updateConnectionStatus("error", "Wrong Network", "Switch to Base Sepolia")
      showNetworkWarning()
      return
    }

    updateConnectionStatus("connecting", "Loading...", "Initializing contract")
    contract = new ethers.Contract(CONTRACT_ADDRESS, CONTRACT_ABI, signer)
    console.log("Contract initialized:", contract.address)

    const shortAddr = userAddress.slice(0, 6) + "..." + userAddress.slice(-4)
    elements.walletBtnTexts.forEach((el) => {
      if (el) el.textContent = shortAddr
    })
    if (elements.walletDisplay) elements.walletDisplay.textContent = shortAddr

    sessionStorage.setItem("walletAddress", userAddress)

    updateConnectedState()
    hideNetworkWarning()
    if (elements.mainContent) elements.mainContent.classList.remove("hidden")
    await loadAchievements()

    updateConnectionStatus("connected", "Connected", shortAddr)
    showNotification("Wallet connected successfully! 🎉", "success")
  } catch (error) {
    console.error("❌ Wallet connection failed:", error)

    if (error.code === 4001) {
      updateConnectionStatus("disconnected", "Rejected", "User rejected connection")
      showNotification("Connection rejected by user.", "warning")
    } else if (error.message && error.message.includes("MetaMask not found")) {
      updateConnectionStatus("no-metamask", "No MetaMask", "MetaMask not detected")
      showNotification("MetaMask not detected. Please install MetaMask.", "error")
    } else {
      updateConnectionStatus("error", "Connection Failed", "See console for details")
      showNotification("Failed to connect wallet. Please try again.", "error")
      alert("Failed to connect wallet. See console for details.")
    }
  }
}

function setupEventListeners() {
  console.log("Setting up event listeners...")

  elements.connectWalletBtns.forEach((btn, index) => {
    if (btn) {
      console.log(`Setting up listener for connect button ${index}`)
      btn.addEventListener("click", (e) => {
        e.preventDefault()
        console.log("Connect wallet button clicked!")
        connectWallet()
      })
    }
  })

  if (elements.switchNetwork) {
    elements.switchNetwork.addEventListener("click", switchToBaseSepolia)
  }

  if (elements.openModal) {
    elements.openModal.addEventListener("click", openModal)
  }

  if (elements.closeModal) {
    elements.closeModal.addEventListener("click", closeModal)
  }

  if (elements.cancelBtn) {
    elements.cancelBtn.addEventListener("click", closeModal)
  }

  if (elements.achievementForm) {
    elements.achievementForm.addEventListener("submit", handleFormSubmit)
  }

  if (elements.learnMoreBtn) {
    elements.learnMoreBtn.addEventListener("click", scrollToFeatures)
  }

  if (elements.viewAchievementsBtn) {
    elements.viewAchievementsBtn.addEventListener("click", scrollToAchievements)
  }

  if (elements.sharePortfolioBtn) {
    elements.sharePortfolioBtn.addEventListener("click", sharePortfolio)
  }

  elements.filterBtns.forEach((btn) => {
    if (btn) {
      btn.addEventListener("click", (e) => {
        const filter = e.target.dataset.filter
        setActiveFilter(filter)
        filterAchievements(filter)
      })
    }
  })

  if (elements.achievementModal) {
    elements.achievementModal.addEventListener("click", (e) => {
      if (e.target === elements.achievementModal) {
        closeModal()
      }
    })
  }

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      closeModal()
    }
  })
}

function updateDisconnectedState() {
  if (document.body) document.body.classList.remove("wallet-connected")
  elements.connectWalletBtns.forEach((btn) => {
    if (btn) btn.style.display = "inline-flex"
  })
  elements.walletBtnTexts.forEach((text) => {
    if (text) text.textContent = "Connect Wallet"
  })
}

function updateConnectedState() {
  if (document.body) document.body.classList.add("wallet-connected")
  const shortAddress = `${userAddress.slice(0, 6)}...${userAddress.slice(-4)}`

  elements.connectWalletBtns.forEach((btn) => {
    if (btn) {
      btn.innerHTML = `<i class="fas fa-check-circle mr-2"></i>Connected: ${shortAddress}`
    }
  })

  if (elements.walletDisplay) {
    elements.walletDisplay.innerHTML = `
      <div class="text-sm font-mono">${shortAddress}</div>
    `
  }

  const stepButtons = document.querySelectorAll(".step-card .btn-secondary")
  stepButtons.forEach((btn, index) => {
    if (btn) {
      btn.disabled = false
      btn.innerHTML =
        index === 0
          ? '<i class="fas fa-plus mr-2"></i>Add Achievement'
          : '<i class="fas fa-share-alt mr-2"></i>Share Portfolio'
    }
  })
}

async function switchToBaseSepolia() {
  try {
    await window.ethereum.request({
      method: "wallet_switchEthereumChain",
      params: [{ chainId: BASE_SEPOLIA_CHAIN_ID }],
    })
  } catch (switchError) {
    if (switchError.code === 4902) {
      try {
        await window.ethereum.request({
          method: "wallet_addEthereumChain",
          params: [
            {
              chainId: BASE_SEPOLIA_CHAIN_ID,
              chainName: "Base Sepolia",
              nativeCurrency: {
                name: "ETH",
                symbol: "ETH",
                decimals: 18,
              },
              rpcUrls: [BASE_SEPOLIA_RPC],
              blockExplorerUrls: ["https://sepolia.basescan.org/"],
            },
          ],
        })
      } catch (addError) {
        showNotification("Failed to add Base Sepolia network. Please add it manually.", "error")
      }
    } else {
      showNotification("Please switch to Base Sepolia network to continue.", "warning")
    }
  }
}

function showNetworkWarning() {
  if (elements.networkWarning) elements.networkWarning.classList.remove("hidden")
  if (elements.mainContent) elements.mainContent.classList.add("hidden")
}

function hideNetworkWarning() {
  if (elements.networkWarning) elements.networkWarning.classList.add("hidden")
}

async function handleAccountsChanged(accounts) {
  if (accounts.length === 0) {
    updateConnectionStatus("disconnected", "Disconnected", "Wallet disconnected")
    updateDisconnectedState()
    if (elements.mainContent) elements.mainContent.classList.add("hidden")
    showNotification("Wallet disconnected.", "warning")
    sessionStorage.removeItem("walletAddress")
  } else if (accounts[0] !== userAddress) {
    updateConnectionStatus("connecting", "Switching...", "Account changed")
    userAddress = accounts[0]
    sessionStorage.setItem("walletAddress", userAddress)
    updateConnectedState()
    await loadAchievements()
    const shortAddr = `${userAddress.slice(0, 6)}...${userAddress.slice(-4)}`
    updateConnectionStatus("connected", "Connected", shortAddr)
    showNotification("Account switched successfully!", "info")
  }
}

async function handleChainChanged(chainId) {
  if (chainId !== BASE_SEPOLIA_CHAIN_ID) {
    updateConnectionStatus("error", "Wrong Network", "Switch to Base Sepolia")
    showNetworkWarning()
  } else {
    updateConnectionStatus("connecting", "Reloading...", "Network switched")
    location.reload()
  }
}

function openModal() {
  if (!userAddress) {
    showNotification("Please connect your wallet first.", "warning")
    return
  }

  if (elements.achievementModal) {
    elements.achievementModal.classList.remove("hidden")
    setTimeout(() => {
      elements.achievementModal.classList.add("show")
    }, 10)
    document.body.style.overflow = "hidden"
  }
}

function closeModal() {
  if (elements.achievementModal) {
    elements.achievementModal.classList.remove("show")
    setTimeout(() => {
      elements.achievementModal.classList.add("hidden")
      if (elements.achievementForm) elements.achievementForm.reset()
    }, 300)
    document.body.style.overflow = "auto"
  }
}

async function handleFormSubmit(e) {
  e.preventDefault()

  const formData = new FormData(e.target)
  const title = formData.get("title").trim()
  const description = formData.get("description").trim()

  if (!title || !description) {
    showNotification("Please fill in both title and description.", "error")
    return
  }

  await addAchievement(title, description)
}

async function addAchievement(title, description) {
  try {
    if (elements.submitBtn) elements.submitBtn.disabled = true
    if (elements.submitText) {
      elements.submitText.innerHTML = '<i class="fas fa-spinner fa-spin mr-2"></i>Adding...'
    }

    const tx = await contract.addAchievement(title, description)

    showNotification("Transaction submitted! Waiting for confirmation...", "info")

    await tx.wait()

    showNotification("Achievement added successfully! 🎉", "success")
    closeModal()
    await loadAchievements()
    updateLastActivity()
  } catch (error) {
    console.error("Error adding achievement:", error)
    let errorMessage = "Failed to add achievement. "

    if (error.code === 4001) {
      errorMessage += "Transaction was rejected."
    } else if (error.message && error.message.includes("Title cannot be empty")) {
      errorMessage += "Title cannot be empty."
    } else if (error.message && error.message.includes("Description cannot be empty")) {
      errorMessage += "Description cannot be empty."
    } else {
      errorMessage += "Please try again."
    }

    showNotification(errorMessage, "error")
  } finally {
    if (elements.submitBtn) elements.submitBtn.disabled = false
    if (elements.submitText) {
      elements.submitText.innerHTML = '<i class="fas fa-plus mr-2"></i>Add Achievement'
    }
  }
}

async function loadAchievements() {
  try {
    if (elements.loadingAchievements) elements.loadingAchievements.style.display = "block"

    const userAchievements = await contract.getAchievements(userAddress)
    achievements = [...userAchievements].reverse()
    const count = achievements.length

    if (elements.userAchievements) elements.userAchievements.textContent = count
    if (elements.achievementCount) elements.achievementCount.textContent = count

    displayAchievements(achievements)

    if (count > 0) {
      updateLastActivity(achievements[0].timestamp)
    }
  } catch (error) {
    console.error("Error loading achievements:", error)
    if (elements.achievementsContainer) {
      elements.achievementsContainer.innerHTML = `
        <div class="text-center py-12">
          <i class="fas fa-exclamation-triangle text-red-400 text-4xl mb-4"></i>
          <p class="text-red-400 text-lg">Failed to load achievements</p>
          <button onclick="loadAchievements()" class="btn-primary mt-4">
            <i class="fas fa-redo mr-2"></i>
            Try Again
          </button>
        </div>
      `
    }
  } finally {
    if (elements.loadingAchievements) elements.loadingAchievements.style.display = "none"
  }
}

function displayAchievements(achievementsToShow) {
  if (!elements.achievementsContainer) return

  if (achievementsToShow.length === 0) {
    elements.achievementsContainer.innerHTML = `
      <div class="empty-state">
        <i class="fas fa-trophy"></i>
        <h3 class="text-xl font-semibold mb-2">No achievements yet</h3>
        <p class="text-gray-400 mb-6">Start building your onchain portfolio by adding your first achievement!</p>
        <button onclick="document.getElementById('open-modal').click()" class="btn-primary">
          <i class="fas fa-plus mr-2"></i>
          Add Your First Achievement
        </button>
      </div>
    `
  } else {
    const achievementCards = achievementsToShow
      .map((achievement, index) => {
        const date = new Date(achievement.timestamp * 1000)
        const isLatest = index === 0 && currentFilter === "all"

        return `
          <div class="achievement-card ${isLatest ? "latest-achievement" : ""}">
            ${
              isLatest
                ? `
                <div class="flex items-center mb-3">
                  <span class="bg-green-500 text-white text-xs font-bold px-2 py-1 rounded-full">
                    <i class="fas fa-star mr-1"></i>LATEST
                  </span>
                </div>
              `
                : ""
            }
            <h3 class="text-xl font-bold text-white mb-3">${escapeHtml(achievement.title)}</h3>
            <p class="text-gray-300 mb-4 leading-relaxed">${escapeHtml(achievement.description)}</p>
            <div class="flex items-center justify-between">
              <div class="flex items-center text-sm text-gray-400">
                <i class="fas fa-clock mr-2"></i>
                <span>${formatDate(date)}</span>
              </div>
              <button class="btn-secondary text-xs px-3 py-1" onclick="shareAchievement('${escapeHtml(achievement.title)}')">
                <i class="fas fa-share mr-1"></i>
                Share
              </button>
            </div>
          </div>
        `
      })
      .join("")

    elements.achievementsContainer.innerHTML = achievementCards
  }
}

function setActiveFilter(filter) {
  currentFilter = filter
  elements.filterBtns.forEach((btn) => {
    if (btn) {
      btn.classList.remove("active")
      if (btn.dataset.filter === filter) {
        btn.classList.add("active")
      }
    }
  })
}

function filterAchievements(filter) {
  let filteredAchievements = [...achievements]

  switch (filter) {
    case "recent":
      filteredAchievements = achievements.slice(0, 5)
      break
    case "oldest":
      filteredAchievements = [...achievements].reverse()
      break
    default:
      break
  }

  displayAchievements(filteredAchievements)
}

async function loadGlobalStats() {
  try {
    setTimeout(() => {
      if (elements.totalUsers) elements.totalUsers.textContent = Math.floor(Math.random() * 1000) + 500
      if (elements.totalAchievementsGlobal)
        elements.totalAchievementsGlobal.textContent = Math.floor(Math.random() * 5000) + 2000
      if (elements.totalTransactions) elements.totalTransactions.textContent = Math.floor(Math.random() * 10000) + 5000
    }, 1000)
  } catch (error) {
    console.error("Error loading global stats:", error)
  }
}

function updateLastActivity(timestamp) {
  if (elements.lastActivity) {
    if (timestamp) {
      const date = new Date(timestamp * 1000)
      elements.lastActivity.textContent = formatDate(date)
    } else {
      elements.lastActivity.textContent = "Just now"
    }
  }
}

function startDynamicUpdates() {
  setInterval(() => {
    if (userAddress && contract) {
      loadAchievements()
    }
  }, 30000)
}

function scrollToFeatures() {
  const featuresSection = document.getElementById("features-section")
  if (featuresSection) {
    featuresSection.scrollIntoView({
      behavior: "smooth",
    })
  }
}

function scrollToAchievements() {
  if (!userAddress) {
    showNotification("Please connect your wallet first.", "warning")
    return
  }
  if (elements.achievementsContainer) {
    elements.achievementsContainer.scrollIntoView({
      behavior: "smooth",
    })
  }
}

function sharePortfolio() {
  if (!userAddress) {
    showNotification("Please connect your wallet first.", "warning")
    return
  }

  const portfolioUrl = `${window.location.origin}?address=${userAddress}`
  navigator.clipboard
    .writeText(portfolioUrl)
    .then(() => {
      showNotification("Portfolio link copied to clipboard! 📋", "success")
    })
    .catch(() => {
      showNotification("Failed to copy link. Please try again.", "error")
    })
}

function shareAchievement(title) {
  const text = `Check out my latest achievement: "${title}" on my Onchain Portfolio!`
  const url = `${window.location.origin}?address=${userAddress}`

  if (navigator.share) {
    navigator.share({
      title: "My Onchain Achievement",
      text: text,
      url: url,
    })
  } else {
    navigator.clipboard
      .writeText(`${text} ${url}`)
      .then(() => {
        showNotification("Achievement shared to clipboard! 📋", "success")
      })
      .catch(() => {
        showNotification("Failed to share achievement.", "error")
      })
  }
}

function showNotification(message, type) {
  if (!elements.notificationContainer) return

  const notification = document.createElement("div")
  notification.className = `notification notification-${type}`

  const icon = {
    success: "fas fa-check-circle",
    error: "fas fa-exclamation-circle",
    warning: "fas fa-exclamation-triangle",
    info: "fas fa-info-circle",
  }[type]

  notification.innerHTML = `
    <i class="${icon} mr-3"></i>
    <span>${message}</span>
  `

  elements.notificationContainer.appendChild(notification)

  setTimeout(() => {
    notification.style.transform = "translateX(-100%)"
    setTimeout(() => {
      notification.remove()
    }, 300)
  }, 5000)
}

function formatDate(date) {
  const now = new Date()
  const diffTime = Math.abs(now - date)
  const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24))

  if (diffDays === 1) {
    return `Today at ${date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`
  } else if (diffDays === 2) {
    return `Yesterday at ${date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`
  } else if (diffDays <= 7) {
    return `${diffDays - 1} days ago`
  } else {
    return date.toLocaleDateString([], {
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    })
  }
}

function escapeHtml(text) {
  const map = {
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;",
  }
  return text.replace(/[&<>"']/g, (m) => map[m])
}

// Connection Status Management
function updateConnectionStatus(status, text, subtext = "") {
  if (!elements.connectionStatus) return

  // Remove all status classes
  elements.connectionStatus.classList.remove(
    "status-connecting",
    "status-connected",
    "status-disconnected",
    "status-error",
    "status-no-metamask",
  )

  // Add new status class
  elements.connectionStatus.classList.add(`status-${status}`)

  // Update text content
  if (elements.statusText) elements.statusText.textContent = text
  if (elements.statusSubtext) elements.statusSubtext.textContent = subtext

  // Show/hide details based on subtext
  if (elements.statusDetails) {
    if (subtext) {
      elements.statusDetails.classList.remove("hidden")
    } else {
      elements.statusDetails.classList.add("hidden")
    }
  }

  console.log(`🔄 Status updated: ${status} - ${text}`)
}

function startConnectionMonitoring() {
  // Monitor connection status every 5 seconds
  setInterval(async () => {
    if (typeof window.ethereum === "undefined") {
      updateConnectionStatus("no-metamask", "No MetaMask", "Please install MetaMask")
      return
    }

    try {
      const accounts = await window.ethereum.request({ method: "eth_accounts" })

      if (accounts.length === 0) {
        updateConnectionStatus("disconnected", "Disconnected", "Click to connect wallet")
        return
      }

      if (!provider) {
        updateConnectionStatus("error", "Connection Error", "Please refresh and reconnect")
        return
      }

      const network = await provider.getNetwork()
      const expectedChainId = Number.parseInt(BASE_SEPOLIA_CHAIN_ID, 16)

      if (network.chainId !== expectedChainId) {
        updateConnectionStatus("error", "Wrong Network", "Switch to Base Sepolia")
        return
      }

      if (userAddress && contract) {
        const shortAddr = `${userAddress.slice(0, 6)}...${userAddress.slice(-4)}`
        updateConnectionStatus("connected", "Connected", shortAddr)
      } else {
        updateConnectionStatus("error", "Contract Error", "Failed to load contract")
      }
    } catch (error) {
      console.error("Connection monitoring error:", error)
      updateConnectionStatus("error", "Connection Error", "Check console for details")
    }
  }, 5000)
}

window.loadAchievements = loadAchievements
window.shareAchievement = shareAchievement
