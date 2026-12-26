--[[
  ================================================================================
  ZENOHUB × FLOWHUB v3.0 — FLOWOP LUXURY ANIME EDITION (VI / EN AUTO)
  - Reuses authentic FlowOp Anime Wallpapers & Logo via writefile + getcustomasset:
    Your Name, Gojo Satoru, Goku UI, Luffy Gear 5, Naruto, Akaza, Zenitsu, Conan
  - 60FPS TweenService UIScale spring animations, Hero Artwork Card, Glass Sidebar
  - Built-in FlowOp-grade Roblox FPS Booster (Low CPU, Texture Strip, Anti-AFK)
  - Auth: Free 24h Key (ZH24-...) via FlowFruit OR Instant 0s VIP Keyless (FFVIP-...)
  ================================================================================
]]

if getgenv().ZenoHubLoaded then
    pcall(function()
        if getgenv().ZenoHubToggle then getgenv().ZenoHubToggle() end
    end)
    return
end
getgenv().ZenoHubLoaded = true

local HttpService = game:GetService("HttpService")
local Players = game:GetService("Players")
local TweenService = game:GetService("TweenService")
local UserInputService = game:GetService("UserInputService")
local LocalizationService = game:GetService("LocalizationService")
local Lighting = game:GetService("Lighting")
local Workspace = game:GetService("Workspace")
local VirtualUser = game:GetService("VirtualUser")
local LocalPlayer = Players.LocalPlayer

local API_BASE = "https://bio-seven-nu.vercel.app/api/flowfruit"
local ASSET_BASE = "https://zslowcuong.github.io/bio/"
local GET_KEY_URL_VI = "https://zslowcuong.github.io/bio/flowfruit/?script=zenohub-loader"
local GET_KEY_URL_EN = "https://zslowcuong.github.io/bio/flowfruit/?script=zenohub-loader&lang=en"
local VIP_URL_VI = "https://zslowcuong.github.io/bio/flowfruit/#vip"
local VIP_URL_EN = "https://zslowcuong.github.io/bio/flowfruit/?lang=en#vip"

local ASSET_DIR = "zenohub_flowop_assets"
local KEY_FILE = "zenohub_flowfruit_key.txt"
local THEME_FILE = "zenohub_flowop_theme.txt"

-- ==================== 1. FLOWOP SIGNATURE ANIME THEMES ====================
local THEMES = {
    {
        id = "yourname",
        name = "✨ Your Name",
        heroTitle = "Kimi no Na wa • Sao Chổi Tiamat",
        heroSubVi = "✨ Hoàng Hôn Kataware-doki & Giao Diện Kính Mờ FlowOp",
        heroSubEn = "✨ Tiamat Comet Dusk & FlowOp Cosmic Glass Engine",
        img = "theme_yourname.jpg",
        bg1 = Color3.fromRGB(11, 21, 54),
        bg2 = Color3.fromRGB(30, 60, 114),
        bg3 = Color3.fromRGB(157, 23, 77),
        accent = Color3.fromRGB(56, 189, 248),
        accent2 = Color3.fromRGB(236, 72, 153),
        card = Color3.fromRGB(13, 23, 44)
    },
    {
        id = "gojo",
        name = "👁️ Gojo Satoru",
        heroTitle = "Gojo Satoru • Lục Nhãn Vô Hạ Hạn",
        heroSubVi = "👁️ Lãnh Địa Vô Lượng Không Xứ • Chú Thuật Sư Đỉnh Cao",
        heroSubEn = "👁️ Unlimited Void Domain • Six Eyes Precision",
        img = "theme_gojo.jpg",
        bg1 = Color3.fromRGB(4, 9, 26),
        bg2 = Color3.fromRGB(12, 74, 110),
        bg3 = Color3.fromRGB(49, 46, 129),
        accent = Color3.fromRGB(56, 189, 248),
        accent2 = Color3.fromRGB(129, 140, 248),
        card = Color3.fromRGB(10, 18, 38)
    },
    {
        id = "goku_ui",
        name = "⚡ Goku UI",
        heroTitle = "Goku • Bản Năng Vô Cực (Ultra Instinct)",
        heroSubVi = "⚡ Hào Quang Bạc Thần Thánh • Phản Xạ Tức Thì 0ms",
        heroSubEn = "⚡ Autonomous Ultra Instinct • Silver Divine Aura",
        img = "theme_goku_ui.jpg",
        bg1 = Color3.fromRGB(9, 13, 24),
        bg2 = Color3.fromRGB(67, 56, 202),
        bg3 = Color3.fromRGB(14, 116, 144),
        accent = Color3.fromRGB(165, 243, 252),
        accent2 = Color3.fromRGB(99, 102, 241),
        card = Color3.fromRGB(13, 18, 34)
    },
    {
        id = "onepiece",
        name = "👒 Luffy Gear 5",
        heroTitle = "Luffy Gear 5 • Thần Mặt Trời Nika",
        heroSubVi = "🥁 Tiếng Trống Tự Do & Sấm Sét Hoàng Kim",
        heroSubEn = "🥁 Drums of Liberation • Sun God Nika Edition",
        img = "theme_onepiece.jpg",
        bg1 = Color3.fromRGB(24, 17, 60),
        bg2 = Color3.fromRGB(76, 29, 149),
        bg3 = Color3.fromRGB(190, 18, 60),
        accent = Color3.fromRGB(250, 204, 21),
        accent2 = Color3.fromRGB(244, 63, 94),
        card = Color3.fromRGB(20, 15, 42)
    },
    {
        id = "naruto",
        name = "🍥 Naruto",
        heroTitle = "Naruto • Lục Đạo Hiền Nhân",
        heroSubVi = "🔥 Hỏa Chí Bất Diệt & Chakra Cửu Vĩ Rực Cháy",
        heroSubEn = "🔥 Six Paths Sage Mode • Kurama Golden Chakra",
        img = "theme_naruto.jpg",
        bg1 = Color3.fromRGB(24, 10, 6),
        bg2 = Color3.fromRGB(124, 45, 18),
        bg3 = Color3.fromRGB(180, 83, 9),
        accent = Color3.fromRGB(251, 146, 60),
        accent2 = Color3.fromRGB(245, 158, 11),
        card = Color3.fromRGB(28, 14, 10)
    },
    {
        id = "akaza",
        name = "❄️ Akaza",
        heroTitle = "Akaza • Thượng Huyền Tam Phá Hoại Sát",
        heroSubVi = "❄️ La Bàn Tuyết Sát • Thượng Huyền Quỷ Nguyệt",
        heroSubEn = "❄️ Destructive Death Compass • Upper Rank Three",
        img = "theme_akaza.jpg",
        bg1 = Color3.fromRGB(18, 8, 28),
        bg2 = Color3.fromRGB(131, 24, 67),
        bg3 = Color3.fromRGB(30, 58, 138),
        accent = Color3.fromRGB(244, 114, 182),
        accent2 = Color3.fromRGB(56, 189, 248),
        card = Color3.fromRGB(22, 12, 34)
    },
    {
        id = "zenitsu",
        name = "⚡ Zenitsu",
        heroTitle = "Zenitsu • Hơi Thở Sấm Sét Thức Thứ Nhất",
        heroSubVi = "⚡ Tích Lịch Nhất Thiểm • Tốc Độ Ánh Chớp",
        heroSubEn = "⚡ Thunderclap and Flash • Godspeed Edition",
        img = "theme_zenitsu.jpg",
        bg1 = Color3.fromRGB(22, 15, 5),
        bg2 = Color3.fromRGB(146, 64, 14),
        bg3 = Color3.fromRGB(202, 138, 4),
        accent = Color3.fromRGB(253, 224, 71),
        accent2 = Color3.fromRGB(249, 115, 22),
        card = Color3.fromRGB(26, 19, 8)
    },
    {
        id = "conan",
        name = "🔍 Conan",
        heroTitle = "Detective Conan • Viên Đạn Bạc",
        heroSubVi = "🔍 Sự Thật Luôn Chỉ Có Một • Kính Định Vị Đêm",
        heroSubEn = "🔍 The Silver Bullet • Midnight Detective Glass",
        img = "theme_conan.jpg",
        bg1 = Color3.fromRGB(4, 10, 26),
        bg2 = Color3.fromRGB(30, 58, 138),
        bg3 = Color3.fromRGB(153, 27, 27),
        accent = Color3.fromRGB(96, 165, 250),
        accent2 = Color3.fromRGB(239, 68, 68),
        card = Color3.fromRGB(10, 18, 36)
    }
}

-- Language auto-detection
local isVi = false
pcall(function()
    local loc = string.lower(tostring(LocalizationService.RobloxLocaleId or ""))
    local sys = string.lower(tostring(LocalizationService.SystemLocaleId or ""))
    if string.find(loc, "vi") or string.find(sys, "vi") then isVi = true end
end)
if getgenv().ZenoHubLang == "vi" then isVi = true end
if getgenv().ZenoHubLang == "en" then isVi = false end
local function tr(vi, en) return isVi and vi or en end

-- ==================== 2. EXECUTOR FILE & CUSTOM ASSET ENGINE ====================
local customAssetFn = getcustomasset or getsynasset
local AssetCache = {}

pcall(function()
    if makefolder and isfolder and not isfolder(ASSET_DIR) then
        makefolder(ASSET_DIR)
    end
end)

local function httpGetRaw(url)
    local ok, res = pcall(function() return game:HttpGet(url) end)
    if ok and res and #res > 0 then return res end
    local req = (syn and syn.request) or (http and http.request) or http_request or request
    if req then
        local ok2, resp = pcall(function() return req({ Url = url, Method = "GET" }) end)
        if ok2 and resp and resp.Body then return resp.Body end
    end
    return nil
end

local function loadFlowOpAssetAsync(fileName, callback)
    if AssetCache[fileName] then
        callback(AssetCache[fileName])
        return
    end
    if not (customAssetFn and writefile and isfile) then
        callback(nil)
        return
    end
    task.spawn(function()
        local localPath = ASSET_DIR .. "/" .. fileName
        local exists = false
        pcall(function() exists = isfile(localPath) end)
        if not exists then
            local bytes = httpGetRaw(ASSET_BASE .. fileName)
            if bytes and #bytes > 512 then
                pcall(function() writefile(localPath, bytes) end)
                exists = true
            end
        end
        if exists then
            local ok, assetId = pcall(function() return customAssetFn(localPath) end)
            if ok and assetId and tostring(assetId) ~= "" then
                AssetCache[fileName] = tostring(assetId)
                callback(AssetCache[fileName])
                return
            end
        end
        callback(nil)
    end)
end

local function safeReadFile(path)
    local ok, s = pcall(function()
        if isfile and readfile and isfile(path) then return readfile(path) end
        return ""
    end)
    return (ok and s) and tostring(s):gsub("%s+", "") or ""
end

local function safeWriteFile(path, val)
    pcall(function()
        if writefile then writefile(path, tostring(val)) end
    end)
end

local function safeReadKey()
    if getgenv().Key and tostring(getgenv().Key) ~= "" then return tostring(getgenv().Key) end
    return safeReadFile(KEY_FILE)
end

local function safeCopy(str)
    local copied = false
    pcall(function()
        local fn = setclipboard or toclipboard or (Clipboard and Clipboard.set)
        if fn then fn(str); copied = true end
    end)
    return copied
end

local function getDeviceHwid()
    local hw = ""
    pcall(function() if gethwid then hw = tostring(gethwid()) end end)
    if hw == "" then
        pcall(function() hw = tostring(game:GetService("RbxAnalyticsService"):GetClientId()) end)
    end
    if hw == "" and LocalPlayer then hw = "UID_" .. tostring(LocalPlayer.UserId) end
    return hw
end

local function verifyKeyRemote(rawKey)
    local clean = tostring(rawKey or ""):gsub("%s+", ""):upper()
    if #clean < 6 then
        return false, nil, tr("Vui lòng nhập mã Key (ZH24-... hoặc FFVIP-...)", "Please enter a valid Key (ZH24-... or FFVIP-...)")
    end
    local url = API_BASE .. "?action=verify_hub_key&key=" .. HttpService:UrlEncode(clean) .. "&hwid=" .. HttpService:UrlEncode(getDeviceHwid())
    local body = httpGetRaw(url)
    if not body then
        return false, nil, tr("Lỗi kết nối máy chủ xác thực — kiểm tra mạng!", "Network error connecting to verification server!")
    end
    local ok, data = pcall(function() return HttpService:JSONDecode(body) end)
    if not ok or type(data) ~= "table" then
        return false, nil, tr("Phản hồi máy chủ không hợp lệ!", "Invalid server response!")
    end
    if data.valid then
        safeWriteFile(KEY_FILE, clean)
        return true, data, nil
    end
    return false, nil, tostring(data.error or tr("Mã Key không hợp lệ hoặc đã hết hạn!", "Invalid or expired Key!"))
end

-- ==================== 3. THEME STATE & UI HELPERS ====================
local currentTheme = THEMES[1]
do
    local savedThemeId = safeReadFile(THEME_FILE)
    for _, th in ipairs(THEMES) do
        if th.id == savedThemeId then currentTheme = th; break end
    end
end

local function tween(obj, dur, props, style, dir)
    local info = TweenInfo.new(dur or 0.28, style or Enum.EasingStyle.Quint, dir or Enum.EasingDirection.Out)
    local tw = TweenService:Create(obj, info, props)
    tw:Play()
    return tw
end

local function round(inst, r)
    local c = Instance.new("UICorner")
    c.CornerRadius = UDim.new(0, r)
    c.Parent = inst
    return c
end

local function stroke(inst, col, th, trans)
    local s = Instance.new("UIStroke")
    s.Color = col
    s.Thickness = th or 1.3
    s.Transparency = trans or 0
    s.ApplyStrokeMode = Enum.ApplyStrokeMode.Border
    s.Parent = inst
    return s
end

local function makeDraggable(frame, handle)
    local dragging, dragInput, dragStart, startPos
    handle.InputBegan:Connect(function(input)
        if input.UserInputType == Enum.UserInputType.MouseButton1 or input.UserInputType == Enum.UserInputType.Touch then
            dragging = true
            dragStart = input.Position
            startPos = frame.Position
            input.Changed:Connect(function()
                if input.UserInputState == Enum.UserInputState.End then dragging = false end
            end)
        end
    end)
    handle.InputChanged:Connect(function(input)
        if input.UserInputType == Enum.UserInputType.MouseMovement or input.UserInputType == Enum.UserInputType.Touch then
            dragInput = input
        end
    end)
    UserInputService.InputChanged:Connect(function(input)
        if input == dragInput and dragging then
            local d = input.Position - dragStart
            tween(frame, 0.08, {
                Position = UDim2.new(startPos.X.Scale, startPos.X.Offset + d.X, startPos.Y.Scale, startPos.Y.Offset + d.Y)
            }, Enum.EasingStyle.Quad, Enum.EasingDirection.Out)
        end
    end)
end

local function getGuiParent()
    local target = nil
    pcall(function() if gethui then target = gethui() end end)
    if not target then pcall(function() target = game:GetService("CoreGui") end) end
    if not target and LocalPlayer then target = LocalPlayer:WaitForChild("PlayerGui") end
    return target
end

local guiParent = getGuiParent()
pcall(function()
    for _, c in ipairs(guiParent:GetChildren()) do
        if c.Name == "ZenoHubFlowOpUI" or c.Name == "ZenoHubFlowFruitUI" then c:Destroy() end
    end
end)

local ScreenGui = Instance.new("ScreenGui")
ScreenGui.Name = "ZenoHubFlowOpUI"
ScreenGui.ResetOnSpawn = false
ScreenGui.ZIndexBehavior = Enum.ZIndexBehavior.Sibling
ScreenGui.Parent = guiParent

-- ==================== 4. FLOATING FLOWOP ORB BUTTON ====================
local OrbBtn = Instance.new("TextButton")
OrbBtn.Size = UDim2.new(0, 52, 0, 52)
OrbBtn.Position = UDim2.new(0, 18, 0.45, -26)
OrbBtn.BackgroundColor3 = Color3.fromRGB(10, 18, 34)
OrbBtn.Text = ""
OrbBtn.AutoButtonColor = false
OrbBtn.Visible = false
OrbBtn.Parent = ScreenGui
round(OrbBtn, 26)
local OrbStroke = stroke(OrbBtn, currentTheme.accent, 2.2, 0)
makeDraggable(OrbBtn, OrbBtn)

local OrbLogo = Instance.new("ImageLabel")
OrbLogo.Size = UDim2.new(1, -6, 1, -6)
OrbLogo.Position = UDim2.new(0, 3, 0, 3)
OrbLogo.BackgroundTransparency = 1
OrbLogo.ScaleType = Enum.ScaleType.Crop
OrbLogo.Parent = OrbBtn
round(OrbLogo, 23)

local OrbTextFallback = Instance.new("TextLabel")
OrbTextFallback.Size = UDim2.new(1, 0, 1, 0)
OrbTextFallback.BackgroundTransparency = 1
OrbTextFallback.Font = Enum.Font.GothamBlack
OrbTextFallback.TextSize = 13
OrbTextFallback.TextColor3 = Color3.fromRGB(56, 189, 248)
OrbTextFallback.Text = "Zeno"
OrbTextFallback.Parent = OrbBtn

loadFlowOpAssetAsync("zenohub_logo.png", function(assetId)
    if assetId then
        OrbLogo.Image = assetId
        OrbTextFallback.Visible = false
    end
end)

-- ==================== 5. MAIN LUXURY GLASS WINDOW ====================
local Main = Instance.new("Frame")
Main.Size = UDim2.new(0, 570, 0, 370)
Main.Position = UDim2.new(0.5, -285, 0.5, -185)
Main.BackgroundColor3 = currentTheme.bg1
Main.BorderSizePixel = 0
Main.ClipsDescendants = true
Main.Parent = ScreenGui
round(Main, 18)
local MainStroke = stroke(Main, currentTheme.accent, 1.8, 0.12)

local MainScale = Instance.new("UIScale")
MainScale.Scale = 0.86
MainScale.Parent = Main

-- Dynamic 3-Stop FlowOp Gradient Backdrop
local MainGrad = Instance.new("UIGradient")
MainGrad.Rotation = 145
MainGrad.Parent = Main

-- Full-Window Subtle Anime Wallpaper Layer (FlowOp Signature!)
local FullWallImg = Instance.new("ImageLabel")
FullWallImg.Size = UDim2.new(1, 0, 1, 0)
FullWallImg.BackgroundTransparency = 1
FullWallImg.ScaleType = Enum.ScaleType.Crop
FullWallImg.ImageTransparency = 0.74
FullWallImg.ZIndex = 1
FullWallImg.Parent = Main
round(FullWallImg, 18)

-- Dark Glass Veil so text stays razor sharp
local GlassVeil = Instance.new("Frame")
GlassVeil.Size = UDim2.new(1, 0, 1, 0)
GlassVeil.BackgroundColor3 = Color3.fromRGB(6, 11, 22)
GlassVeil.BackgroundTransparency = 0.26
GlassVeil.BorderSizePixel = 0
GlassVeil.ZIndex = 2
GlassVeil.Parent = Main
round(GlassVeil, 18)

-- Top Header Bar
local TopBar = Instance.new("Frame")
TopBar.Size = UDim2.new(1, 0, 0, 44)
TopBar.BackgroundColor3 = Color3.fromRGB(8, 14, 28)
TopBar.BackgroundTransparency = 0.22
TopBar.BorderSizePixel = 0
TopBar.ZIndex = 5
TopBar.Parent = Main
makeDraggable(Main, TopBar)

local TopLogo = Instance.new("ImageLabel")
TopLogo.Size = UDim2.new(0, 28, 0, 28)
TopLogo.Position = UDim2.new(0, 12, 0.5, -14)
TopLogo.BackgroundColor3 = Color3.fromRGB(16, 28, 48)
TopLogo.ScaleType = Enum.ScaleType.Crop
TopLogo.ZIndex = 6
TopLogo.Parent = TopBar
round(TopLogo, 8)
local TopLogoStroke = stroke(TopLogo, currentTheme.accent, 1.2, 0.2)
loadFlowOpAssetAsync("zenohub_logo.png", function(id)
    if id then TopLogo.Image = id end
end)

local TitleLbl = Instance.new("TextLabel")
TitleLbl.Size = UDim2.new(1, -210, 0, 20)
TitleLbl.Position = UDim2.new(0, 48, 0, 5)
TitleLbl.BackgroundTransparency = 1
TitleLbl.Font = Enum.Font.GothamBlack
TitleLbl.TextSize = 14
TitleLbl.TextXAlignment = Enum.TextXAlignment.Left
TitleLbl.TextColor3 = Color3.fromRGB(248, 250, 252)
TitleLbl.Text = "ZenoHub × FlowHub"
TitleLbl.ZIndex = 6
TitleLbl.Parent = TopBar

local SubBrandLbl = Instance.new("TextLabel")
SubBrandLbl.Size = UDim2.new(1, -210, 0, 15)
SubBrandLbl.Position = UDim2.new(0, 48, 0, 24)
SubBrandLbl.BackgroundTransparency = 1
SubBrandLbl.Font = Enum.Font.GothamBold
SubBrandLbl.TextSize = 10
SubBrandLbl.TextXAlignment = Enum.TextXAlignment.Left
SubBrandLbl.TextColor3 = currentTheme.accent
SubBrandLbl.Text = "FLOWOP ANIME ENGINE v3.0 • MULTI-GAME"
SubBrandLbl.ZIndex = 6
SubBrandLbl.Parent = TopBar

local function makeTopPill(txt, xOffset, w, bgCol, txtCol)
    local b = Instance.new("TextButton")
    b.Size = UDim2.new(0, w, 0, 26)
    b.Position = UDim2.new(1, xOffset, 0.5, -13)
    b.BackgroundColor3 = bgCol
    b.Font = Enum.Font.GothamBold
    b.TextSize = 11
    b.TextColor3 = txtCol
    b.Text = txt
    b.ZIndex = 6
    b.Parent = TopBar
    round(b, 8)
    return b
end

local ThemeQuickBtn = makeTopPill("🎨 Theme", -174, 66, Color3.fromRGB(22, 34, 58), Color3.fromRGB(248, 250, 252))
local LangBtn = makeTopPill(isVi and "EN" or "VI", -102, 36, Color3.fromRGB(18, 32, 54), Color3.fromRGB(125, 211, 252))
local MinBtn = makeTopPill("—", -62, 26, Color3.fromRGB(22, 36, 58), Color3.fromRGB(226, 232, 240))
local CloseBtn = makeTopPill("✕", -32, 24, Color3.fromRGB(76, 18, 34), Color3.fromRGB(253, 164, 175))

local isWindowOpen = true
local function setWindowOpen(openState)
    isWindowOpen = openState
    if openState then
        OrbBtn.Visible = false
        Main.Visible = true
        MainScale.Scale = 0.86
        tween(MainScale, 0.34, { Scale = 1 }, Enum.EasingStyle.Back, Enum.EasingDirection.Out)
    else
        local tw = tween(MainScale, 0.2, { Scale = 0.86 }, Enum.EasingStyle.Quint, Enum.EasingDirection.In)
        tw.Completed:Connect(function()
            if not isWindowOpen then
                Main.Visible = false
                OrbBtn.Visible = true
            end
        end)
    end
end

getgenv().ZenoHubToggle = function() setWindowOpen(not isWindowOpen) end
MinBtn.MouseButton1Click:Connect(function() setWindowOpen(false) end)
OrbBtn.MouseButton1Click:Connect(function() setWindowOpen(true) end)
CloseBtn.MouseButton1Click:Connect(function()
    getgenv().ZenoHubLoaded = false
    ScreenGui:Destroy()
end)

-- Content Root (below TopBar)
local ContentRoot = Instance.new("Frame")
ContentRoot.Size = UDim2.new(1, -20, 1, -54)
ContentRoot.Position = UDim2.new(0, 10, 0, 48)
ContentRoot.BackgroundTransparency = 1
ContentRoot.ZIndex = 5
ContentRoot.Parent = Main

-- Apply FlowOp Theme Live
local HeroArtImg = nil
local HeroTitleRef = nil
local HeroSubRef = nil
local HeroStrokeRef = nil

local function applyTheme(th)
    currentTheme = th
    safeWriteFile(THEME_FILE, th.id)
    MainGrad.Color = ColorSequence.new({
        ColorSequenceKeypoint.new(0, th.bg1),
        ColorSequenceKeypoint.new(0.55, th.bg2),
        ColorSequenceKeypoint.new(1, th.bg3)
    })
    tween(MainStroke, 0.25, { Color = th.accent })
    tween(OrbStroke, 0.25, { Color = th.accent })
    tween(TopLogoStroke, 0.25, { Color = th.accent })
    tween(SubBrandLbl, 0.25, { TextColor3 = th.accent })
    if HeroStrokeRef then tween(HeroStrokeRef, 0.25, { Color = th.accent }) end
    if HeroTitleRef then HeroTitleRef.Text = th.heroTitle end
    if HeroSubRef then HeroSubRef.Text = isVi and th.heroSubVi or th.heroSubEn end

    loadFlowOpAssetAsync(th.img, function(assetId)
        if currentTheme.id ~= th.id then return end
        if assetId then
            FullWallImg.Image = assetId
            if HeroArtImg then
                HeroArtImg.Image = assetId
                HeroArtImg.ImageTransparency = 0.14
            end
        end
    end)
end

-- ==================== 6. FLOWOP-GRADE ROBLOX FPS BOOSTER & ANTI-AFK ====================
local antiAfkConn = nil
local fpsState = { lowCpu = false, antiAfk = true }

local function setAntiAfk(on)
    fpsState.antiAfk = on
    if antiAfkConn then antiAfkConn:Disconnect(); antiAfkConn = nil end
    if on and LocalPlayer then
        antiAfkConn = LocalPlayer.Idled:Connect(function()
            pcall(function()
                VirtualUser:CaptureController()
                VirtualUser:ClickButton2(Vector2.new())
            end)
        end)
    end
end
setAntiAfk(true)

local function applyFlowOpRobloxFpsBoost()
    fpsState.lowCpu = true
    pcall(function()
        Lighting.GlobalShadows = false
        Lighting.FogEnd = 9e9
        Lighting.Brightness = 1.5
        for _, v in ipairs(Lighting:GetDescendants()) do
            if v:IsA("PostEffect") or v:IsA("Atmosphere") or v:IsA("Sky") then
                if v:IsA("PostEffect") then v.Enabled = false end
            end
        end
    end)
    pcall(function()
        for _, obj in ipairs(Workspace:GetDescendants()) do
            if obj:IsA("BasePart") then
                obj.Material = Enum.Material.SmoothPlastic
                obj.Reflectance = 0
                obj.CastShadow = false
            elseif obj:IsA("Decal") or obj:IsA("Texture") then
                obj.Transparency = 0.85
            elseif obj:IsA("ParticleEmitter") or obj:IsA("Trail") then
                obj.Lifetime = NumberRange.new(0)
            end
        end
    end)
    pcall(function()
        if setfpscap then setfpscap(120) end
    end)
end

-- ==================== 7. VIEWS: KEY GATE & LUXURY 4-TAB HUB ====================
local currentAuthData = nil
local activeTab = "scripts"
local renderKeyView, renderHubView

local function buildHeroCard(parent, heightPx)
    local Hero = Instance.new("Frame")
    Hero.Size = UDim2.new(1, 0, 0, heightPx)
    Hero.BackgroundColor3 = currentTheme.bg2
    Hero.BorderSizePixel = 0
    Hero.ClipsDescendants = true
    Hero.ZIndex = 6
    Hero.Parent = parent
    round(Hero, 14)
    HeroStrokeRef = stroke(Hero, currentTheme.accent, 1.4, 0.2)

    local HGrad = Instance.new("UIGradient")
    HGrad.Rotation = 135
    HGrad.Color = ColorSequence.new({
        ColorSequenceKeypoint.new(0, currentTheme.bg1),
        ColorSequenceKeypoint.new(0.6, currentTheme.bg2),
        ColorSequenceKeypoint.new(1, currentTheme.bg3)
    })
    HGrad.Parent = Hero

    HeroArtImg = Instance.new("ImageLabel")
    HeroArtImg.Size = UDim2.new(1, 0, 1, 0)
    HeroArtImg.BackgroundTransparency = 1
    HeroArtImg.ScaleType = Enum.ScaleType.Crop
    HeroArtImg.ImageTransparency = 0.2
    HeroArtImg.ZIndex = 6
    HeroArtImg.Parent = Hero
    round(HeroArtImg, 14)

    local HShade = Instance.new("Frame")
    HShade.Size = UDim2.new(1, 0, 1, 0)
    HShade.BackgroundColor3 = Color3.fromRGB(4, 8, 18)
    HShade.BackgroundTransparency = 0.35
    HShade.BorderSizePixel = 0
    HShade.ZIndex = 7
    HShade.Parent = Hero
    round(HShade, 14)

    local Badge = Instance.new("TextLabel")
    Badge.Size = UDim2.new(0, 175, 0, 18)
    Badge.Position = UDim2.new(0, 12, 0, 8)
    Badge.BackgroundColor3 = Color3.fromRGB(8, 15, 30)
    Badge.BackgroundTransparency = 0.2
    Badge.Font = Enum.Font.GothamBlack
    Badge.TextSize = 9.5
    Badge.TextColor3 = currentTheme.accent
    Badge.Text = "✨ FLOWOP ANIME THEME"
    Badge.ZIndex = 8
    Badge.Parent = Hero
    round(Badge, 9)

    HeroTitleRef = Instance.new("TextLabel")
    HeroTitleRef.Size = UDim2.new(1, -24, 0, 22)
    HeroTitleRef.Position = UDim2.new(0, 12, 0, 29)
    HeroTitleRef.BackgroundTransparency = 1
    HeroTitleRef.Font = Enum.Font.GothamBlack
    HeroTitleRef.TextSize = 15
    HeroTitleRef.TextXAlignment = Enum.TextXAlignment.Left
    HeroTitleRef.TextColor3 = Color3.fromRGB(255, 255, 255)
    HeroTitleRef.Text = currentTheme.heroTitle
    HeroTitleRef.ZIndex = 8
    HeroTitleRef.Parent = Hero

    HeroSubRef = Instance.new("TextLabel")
    HeroSubRef.Size = UDim2.new(1, -24, 0, 16)
    HeroSubRef.Position = UDim2.new(0, 12, 0, 50)
    HeroSubRef.BackgroundTransparency = 1
    HeroSubRef.Font = Enum.Font.GothamMedium
    HeroSubRef.TextSize = 11
    HeroSubRef.TextXAlignment = Enum.TextXAlignment.Left
    HeroSubRef.TextColor3 = Color3.fromRGB(226, 232, 240)
    HeroSubRef.Text = isVi and currentTheme.heroSubVi or currentTheme.heroSubEn
    HeroSubRef.ZIndex = 8
    HeroSubRef.Parent = Hero

    loadFlowOpAssetAsync(currentTheme.img, function(id)
        if id and HeroArtImg then HeroArtImg.Image = id end
    end)

    return Hero
end

renderKeyView = function(initialMsg)
    ContentRoot:ClearAllChildren()
    buildHeroCard(ContentRoot, 76)

    local Card = Instance.new("Frame")
    Card.Size = UDim2.new(1, 0, 1, -86)
    Card.Position = UDim2.new(0, 0, 0, 84)
    Card.BackgroundColor3 = Color3.fromRGB(10, 17, 32)
    Card.BackgroundTransparency = 0.16
    Card.BorderSizePixel = 0
    Card.ZIndex = 6
    Card.Parent = ContentRoot
    round(Card, 14)
    stroke(Card, Color3.fromRGB(45, 65, 98), 1, 0.25)

    local Desc = Instance.new("TextLabel")
    Desc.Size = UDim2.new(1, -28, 0, 34)
    Desc.Position = UDim2.new(0, 14, 0, 10)
    Desc.BackgroundTransparency = 1
    Desc.Font = Enum.Font.GothamMedium
    Desc.TextSize = 11.5
    Desc.TextWrapped = true
    Desc.TextXAlignment = Enum.TextXAlignment.Left
    Desc.TextColor3 = Color3.fromRGB(203, 213, 225)
    Desc.Text = tr(
        "🔑 Nhập mã Key 24h miễn phí (ZH24-...) hoặc mã VIP Keyless (FFVIP-...) để mở trọn bộ Kho Script Đa Game & Tối Ưu FPS!",
        "🔑 Enter your Free 24h Key (ZH24-...) or VIP Keyless code (FFVIP-...) to unlock the Multi-Game Hub & FPS Optimizer!"
    )
    Desc.ZIndex = 7
    Desc.Parent = Card

    local KeyBox = Instance.new("TextBox")
    KeyBox.Size = UDim2.new(1, -28, 0, 40)
    KeyBox.Position = UDim2.new(0, 14, 0, 48)
    KeyBox.BackgroundColor3 = Color3.fromRGB(5, 10, 20)
    KeyBox.TextColor3 = Color3.fromRGB(54, 226, 198)
    KeyBox.PlaceholderColor3 = Color3.fromRGB(100, 116, 139)
    KeyBox.PlaceholderText = tr("Dán mã ZH24-XXXX... hoặc FFVIP-XXXX... vào đây", "Paste ZH24-XXXX... or FFVIP-XXXX... here")
    KeyBox.Text = safeReadKey()
    KeyBox.Font = Enum.Font.Code
    KeyBox.TextSize = 13
    KeyBox.ClearTextOnFocus = false
    KeyBox.ZIndex = 7
    KeyBox.Parent = Card
    round(KeyBox, 10)
    stroke(KeyBox, currentTheme.accent, 1.2, 0.25)

    local StatusLbl = Instance.new("TextLabel")
    StatusLbl.Size = UDim2.new(1, -28, 0, 22)
    StatusLbl.Position = UDim2.new(0, 14, 0, 92)
    StatusLbl.BackgroundTransparency = 1
    StatusLbl.Font = Enum.Font.GothamBold
    StatusLbl.TextSize = 11.2
    StatusLbl.TextColor3 = Color3.fromRGB(251, 191, 36)
    StatusLbl.Text = initialMsg or ""
    StatusLbl.ZIndex = 7
    StatusLbl.Parent = Card

    local BtnVerify = Instance.new("TextButton")
    BtnVerify.Size = UDim2.new(1, -28, 0, 40)
    BtnVerify.Position = UDim2.new(0, 14, 0, 118)
    BtnVerify.BackgroundColor3 = currentTheme.accent
    BtnVerify.TextColor3 = Color3.fromRGB(4, 15, 28)
    BtnVerify.Font = Enum.Font.GothamBlack
    BtnVerify.TextSize = 13
    BtnVerify.Text = tr("🚀 KÍCH HOẠT & MỞ ZENOHUB v3.0", "🚀 VERIFY KEY & LAUNCH ZENOHUB v3.0")
    BtnVerify.ZIndex = 7
    BtnVerify.Parent = Card
    round(BtnVerify, 11)

    local BtnGetKey = Instance.new("TextButton")
    BtnGetKey.Size = UDim2.new(0.48, -14, 0, 36)
    BtnGetKey.Position = UDim2.new(0, 14, 0, 166)
    BtnGetKey.BackgroundColor3 = Color3.fromRGB(16, 30, 54)
    BtnGetKey.TextColor3 = Color3.fromRGB(186, 230, 253)
    BtnGetKey.Font = Enum.Font.GothamBold
    BtnGetKey.TextSize = 11.5
    BtnGetKey.Text = tr("🔑 Lấy Key 24h (Copy Link)", "🔑 Get Free 24h Key")
    BtnGetKey.ZIndex = 7
    BtnGetKey.Parent = Card
    round(BtnGetKey, 10)
    stroke(BtnGetKey, currentTheme.accent, 1, 0.35)

    local BtnVip = Instance.new("TextButton")
    BtnVip.Size = UDim2.new(0.48, -14, 0, 36)
    BtnVip.Position = UDim2.new(0.52, 0, 0, 166)
    BtnVip.BackgroundColor3 = Color3.fromRGB(54, 28, 12)
    BtnVip.TextColor3 = Color3.fromRGB(253, 230, 138)
    BtnVip.Font = Enum.Font.GothamBold
    BtnVip.TextSize = 11.5
    BtnVip.Text = tr("👑 Mở VIP Keyless (0 Giây)", "👑 Get VIP Keyless (0s)")
    BtnVip.ZIndex = 7
    BtnVip.Parent = Card
    round(BtnVip, 10)
    stroke(BtnVip, Color3.fromRGB(245, 158, 11), 1, 0.25)

    BtnGetKey.MouseButton1Click:Connect(function()
        local url = isVi and GET_KEY_URL_VI or GET_KEY_URL_EN
        if safeCopy(url) then
            StatusLbl.TextColor3 = Color3.fromRGB(74, 222, 128)
            StatusLbl.Text = tr("✓ Đã copy link lấy Key 24h! Mở Chrome/Safari dán link để nhận Key.", "✓ Copied 24h Key URL! Paste in browser to claim your Key.")
        else
            KeyBox.Text = url
        end
    end)

    BtnVip.MouseButton1Click:Connect(function()
        local url = isVi and VIP_URL_VI or VIP_URL_EN
        if safeCopy(url) then
            StatusLbl.TextColor3 = Color3.fromRGB(253, 224, 71)
            StatusLbl.Text = tr("✓ Đã copy link VIP Keyless! Mở trình duyệt nhận VIP tự động 5s.", "✓ Copied VIP Keyless URL! Open browser for instant access.")
        else
            KeyBox.Text = url
        end
    end)

    BtnVerify.MouseButton1Click:Connect(function()
        StatusLbl.TextColor3 = Color3.fromRGB(125, 211, 252)
        StatusLbl.Text = tr("⏳ Đang xác thực Key...", "⏳ Verifying Key...")
        task.spawn(function()
            local ok, data, err = verifyKeyRemote(KeyBox.Text)
            if ok and data then
                currentAuthData = data
                renderHubView(data)
            else
                StatusLbl.TextColor3 = Color3.fromRGB(251, 113, 133)
                StatusLbl.Text = "❌ " .. tostring(err)
            end
        end)
    end)
end

renderHubView = function(authData)
    ContentRoot:ClearAllChildren()
    buildHeroCard(ContentRoot, 72)

    -- Left Glass Sidebar (4 Tabs like FlowOp Pro Drawer)
    local Sidebar = Instance.new("Frame")
    Sidebar.Size = UDim2.new(0, 138, 1, -80)
    Sidebar.Position = UDim2.new(0, 0, 0, 80)
    Sidebar.BackgroundColor3 = Color3.fromRGB(9, 15, 28)
    Sidebar.BackgroundTransparency = 0.18
    Sidebar.BorderSizePixel = 0
    Sidebar.ZIndex = 6
    Sidebar.Parent = ContentRoot
    round(Sidebar, 13)
    stroke(Sidebar, Color3.fromRGB(38, 58, 92), 1, 0.3)

    local SideLayout = Instance.new("UIListLayout")
    SideLayout.Padding = UDim.new(0, 6)
    SideLayout.HorizontalAlignment = Enum.HorizontalAlignment.Center
    SideLayout.Parent = Sidebar

    local SidePad = Instance.new("UIPadding")
    SidePad.PaddingTop = UDim.new(0, 8)
    SidePad.Parent = Sidebar

    -- Right Main Panel
    local Panel = Instance.new("Frame")
    Panel.Size = UDim2.new(1, -146, 1, -80)
    Panel.Position = UDim2.new(0, 146, 0, 80)
    Panel.BackgroundColor3 = Color3.fromRGB(9, 16, 30)
    Panel.BackgroundTransparency = 0.18
    Panel.BorderSizePixel = 0
    Panel.ZIndex = 6
    Panel.Parent = ContentRoot
    round(Panel, 13)
    stroke(Panel, Color3.fromRGB(38, 58, 92), 1, 0.3)

    local tabs = {
        { id = "scripts", labelVi = "📜 Kho Script", labelEn = "📜 Script Hub" },
        { id = "themes",  labelVi = "🎨 Theme FlowOp", labelEn = "🎨 Anime Themes" },
        { id = "fps",     labelVi = "⚡ Tối Ưu FPS", labelEn = "⚡ FPS Booster" },
        { id = "account", labelVi = "👑 Bản Quyền", labelEn = "👑 License Key" }
    }

    local tabBtns = {}
    local renderPanelContent

    for _, tb in ipairs(tabs) do
        local b = Instance.new("TextButton")
        b.Size = UDim2.new(1, -14, 0, 36)
        b.Font = Enum.Font.GothamBold
        b.TextSize = 11.5
        b.TextXAlignment = Enum.TextXAlignment.Left
        b.Text = "   " .. (isVi and tb.labelVi or tb.labelEn)
        b.ZIndex = 7
        b.Parent = Sidebar
        round(b, 9)
        tabBtns[tb.id] = b
        b.MouseButton1Click:Connect(function()
            activeTab = tb.id
            renderPanelContent()
        end)
    end

    renderPanelContent = function()
        for id, b in pairs(tabBtns) do
            local act = (id == activeTab)
            tween(b, 0.2, {
                BackgroundColor3 = act and currentTheme.accent or Color3.fromRGB(16, 26, 46),
                TextColor3 = act and Color3.fromRGB(4, 15, 28) or Color3.fromRGB(203, 213, 225)
            })
        end
        Panel:ClearAllChildren()

        if activeTab == "scripts" then
            local scripts = type(authData.scripts) == "table" and authData.scripts or {}
            local curPlace = tonumber(game.PlaceId) or 0
            local selectedGame = "ALL"

            local FilterScroll = Instance.new("ScrollingFrame")
            FilterScroll.Size = UDim2.new(1, -16, 0, 28)
            FilterScroll.Position = UDim2.new(0, 8, 0, 8)
            FilterScroll.BackgroundTransparency = 1
            FilterScroll.ScrollBarThickness = 2
            FilterScroll.CanvasSize = UDim2.new(0, 620, 0, 28)
            FilterScroll.ZIndex = 7
            FilterScroll.Parent = Panel

            local ListScroll = Instance.new("ScrollingFrame")
            ListScroll.Size = UDim2.new(1, -16, 1, -46)
            ListScroll.Position = UDim2.new(0, 8, 0, 40)
            ListScroll.BackgroundTransparency = 1
            ListScroll.ScrollBarThickness = 3
            ListScroll.ZIndex = 7
            ListScroll.Parent = Panel

            local games = { "ALL" }
            local seen = { ALL = true }
            for _, s in ipairs(scripts) do
                local g = tostring(s.game or "Roblox")
                if not seen[g] then seen[g] = true; table.insert(games, g) end
            end

            local drawScripts
            drawScripts = function()
                FilterScroll:ClearAllChildren()
                local fl = Instance.new("UIListLayout")
                fl.FillDirection = Enum.FillDirection.Horizontal
                fl.Padding = UDim.new(0, 5)
                fl.Parent = FilterScroll

                for _, g in ipairs(games) do
                    local act = (selectedGame == g)
                    local lbl = (g == "ALL") and tr("🔥 Tất cả", "🔥 All") or g
                    local c = Instance.new("TextButton")
                    c.Size = UDim2.new(0, math.max(66, #lbl * 6 + 18), 0, 24)
                    c.BackgroundColor3 = act and currentTheme.accent or Color3.fromRGB(18, 30, 52)
                    c.TextColor3 = act and Color3.fromRGB(4, 15, 28) or Color3.fromRGB(226, 232, 240)
                    c.Font = Enum.Font.GothamBold
                    c.TextSize = 10.5
                    c.Text = lbl
                    c.ZIndex = 8
                    c.Parent = FilterScroll
                    round(c, 12)
                    c.MouseButton1Click:Connect(function()
                        selectedGame = g
                        drawScripts()
                    end)
                end

                ListScroll:ClearAllChildren()
                local ll = Instance.new("UIListLayout")
                ll.Padding = UDim.new(0, 6)
                ll.Parent = ListScroll

                -- Sort scripts matching current PlaceId to top!
                local ordered = {}
                for _, s in ipairs(scripts) do
                    if selectedGame == "ALL" or tostring(s.game) == selectedGame then
                        local matchHere = false
                        if type(s.placeIds) == "table" then
                            for _, pid in ipairs(s.placeIds) do
                                if tonumber(pid) == curPlace then matchHere = true; break end
                            end
                        end
                        table.insert(ordered, { s = s, match = matchHere })
                    end
                end
                table.sort(ordered, function(a, b)
                    if a.match ~= b.match then return a.match end
                    return false
                end)

                for _, item in ipairs(ordered) do
                    local s = item.s
                    local row = Instance.new("Frame")
                    row.Size = UDim2.new(1, -6, 0, 50)
                    row.BackgroundColor3 = item.match and Color3.fromRGB(16, 34, 58) or Color3.fromRGB(14, 23, 42)
                    row.BackgroundTransparency = 0.12
                    row.ZIndex = 8
                    row.Parent = ListScroll
                    round(row, 10)
                    stroke(row, item.match and currentTheme.accent or Color3.fromRGB(34, 54, 86), 1, 0.25)

                    local tLbl = Instance.new("TextLabel")
                    tLbl.Size = UDim2.new(1, -98, 0, 22)
                    tLbl.Position = UDim2.new(0, 10, 0, 5)
                    tLbl.BackgroundTransparency = 1
                    tLbl.Font = Enum.Font.GothamBold
                    tLbl.TextSize = 11.5
                    tLbl.TextXAlignment = Enum.TextXAlignment.Left
                    tLbl.TextTruncate = Enum.TextTruncate.AtEnd
                    tLbl.TextColor3 = Color3.fromRGB(248, 250, 252)
                    tLbl.Text = (item.match and "🟢 " or "") .. (isVi and tostring(s.titleVi or s.titleEn) or tostring(s.titleEn or s.titleVi))
                    tLbl.ZIndex = 9
                    tLbl.Parent = row

                    local subLbl = Instance.new("TextLabel")
                    subLbl.Size = UDim2.new(1, -98, 0, 16)
                    subLbl.Position = UDim2.new(0, 10, 0, 27)
                    subLbl.BackgroundTransparency = 1
                    subLbl.Font = Enum.Font.GothamMedium
                    subLbl.TextSize = 10
                    subLbl.TextXAlignment = Enum.TextXAlignment.Left
                    subLbl.TextColor3 = currentTheme.accent
                    subLbl.Text = "🎮 " .. tostring(s.game) .. (s.badge and (" • " .. tostring(s.badge)) or "")
                    subLbl.ZIndex = 9
                    subLbl.Parent = row

                    local runBtn = Instance.new("TextButton")
                    runBtn.Size = UDim2.new(0, 78, 0, 32)
                    runBtn.Position = UDim2.new(1, -86, 0.5, -16)
                    runBtn.BackgroundColor3 = currentTheme.accent
                    runBtn.TextColor3 = Color3.fromRGB(4, 15, 28)
                    runBtn.Font = Enum.Font.GothamBlack
                    runBtn.TextSize = 11
                    runBtn.Text = tr("▶ Chạy", "▶ Run")
                    runBtn.ZIndex = 9
                    runBtn.Parent = row
                    round(runBtn, 8)

                    runBtn.MouseButton1Click:Connect(function()
                        runBtn.Text = "⏳..."
                        task.spawn(function()
                            local raw = httpGetRaw(tostring(s.loaderUrl))
                            if raw then
                                setWindowOpen(false)
                                local fn = loadstring(raw)
                                if fn then pcall(fn) end
                            end
                            runBtn.Text = tr("▶ Chạy", "▶ Run")
                        end)
                    end)
                end
                ListScroll.CanvasSize = UDim2.new(0, 0, 0, #ordered * 56 + 8)
            end
            drawScripts()

        elseif activeTab == "themes" then
            local Hdr = Instance.new("TextLabel")
            Hdr.Size = UDim2.new(1, -20, 0, 24)
            Hdr.Position = UDim2.new(0, 10, 0, 8)
            Hdr.BackgroundTransparency = 1
            Hdr.Font = Enum.Font.GothamBlack
            Hdr.TextSize = 12.5
            Hdr.TextXAlignment = Enum.TextXAlignment.Left
            Hdr.TextColor3 = Color3.fromRGB(248, 250, 252)
            Hdr.Text = tr("🎨 Kho 8 Hình Nền Anime Độc Quyền Từ App FlowOp", "🎨 8 Official Anime Wallpapers Powered by FlowOp")
            Hdr.ZIndex = 8
            Hdr.Parent = Panel

            local GridScroll = Instance.new("ScrollingFrame")
            GridScroll.Size = UDim2.new(1, -16, 1, -40)
            GridScroll.Position = UDim2.new(0, 8, 0, 34)
            GridScroll.BackgroundTransparency = 1
            GridScroll.ScrollBarThickness = 3
            GridScroll.CanvasSize = UDim2.new(0, 0, 0, 235)
            GridScroll.ZIndex = 8
            GridScroll.Parent = Panel

            local Grid = Instance.new("UIGridLayout")
            Grid.CellSize = UDim2.new(0.48, 0, 0, 50)
            Grid.CellPadding = UDim2.new(0.03, 0, 0, 7)
            Grid.Parent = GridScroll

            for _, th in ipairs(THEMES) do
                local card = Instance.new("TextButton")
                card.BackgroundColor3 = th.bg2
                card.Text = ""
                card.AutoButtonColor = false
                card.ClipsDescendants = true
                card.ZIndex = 9
                card.Parent = GridScroll
                round(card, 10)
                stroke(card, (currentTheme.id == th.id) and th.accent or Color3.fromRGB(45, 65, 95), (currentTheme.id == th.id) and 2 or 1)

                local thumb = Instance.new("ImageLabel")
                thumb.Size = UDim2.new(1, 0, 1, 0)
                thumb.BackgroundTransparency = 1
                thumb.ScaleType = Enum.ScaleType.Crop
                thumb.ImageTransparency = 0.3
                thumb.ZIndex = 9
                thumb.Parent = card
                round(thumb, 10)
                loadFlowOpAssetAsync(th.img, function(id)
                    if id then thumb.Image = id end
                end)

                local lbl = Instance.new("TextLabel")
                lbl.Size = UDim2.new(1, -12, 1, 0)
                lbl.Position = UDim2.new(0, 8, 0, 0)
                lbl.BackgroundTransparency = 1
                lbl.Font = Enum.Font.GothamBlack
                lbl.TextSize = 12
                lbl.TextXAlignment = Enum.TextXAlignment.Left
                lbl.TextColor3 = Color3.fromRGB(255, 255, 255)
                lbl.TextStrokeTransparency = 0.25
                lbl.Text = th.name .. ((currentTheme.id == th.id) and "  ✓" or "")
                lbl.ZIndex = 10
                lbl.Parent = card

                card.MouseButton1Click:Connect(function()
                    applyTheme(th)
                    renderPanelContent()
                end)
            end

        elseif activeTab == "fps" then
            local List = Instance.new("Frame")
            List.Size = UDim2.new(1, -20, 1, -16)
            List.Position = UDim2.new(0, 10, 0, 8)
            List.BackgroundTransparency = 1
            List.ZIndex = 8
            List.Parent = Panel

            local ll = Instance.new("UIListLayout")
            ll.Padding = UDim.new(0, 8)
            ll.Parent = List

            local function addToggleCard(title, sub, btnTxt, onClick)
                local c = Instance.new("Frame")
                c.Size = UDim2.new(1, 0, 0, 56)
                c.BackgroundColor3 = Color3.fromRGB(14, 24, 44)
                c.ZIndex = 8
                c.Parent = List
                round(c, 10)
                stroke(c, Color3.fromRGB(36, 58, 92), 1)

                local t1 = Instance.new("TextLabel")
                t1.Size = UDim2.new(1, -110, 0, 22)
                t1.Position = UDim2.new(0, 10, 0, 6)
                t1.BackgroundTransparency = 1
                t1.Font = Enum.Font.GothamBold
                t1.TextSize = 12
                t1.TextXAlignment = Enum.TextXAlignment.Left
                t1.TextColor3 = Color3.fromRGB(248, 250, 252)
                t1.Text = title
                t1.ZIndex = 9
                t1.Parent = c

                local t2 = Instance.new("TextLabel")
                t2.Size = UDim2.new(1, -110, 0, 18)
                t2.Position = UDim2.new(0, 10, 0, 28)
                t2.BackgroundTransparency = 1
                t2.Font = Enum.Font.Gotham
                t2.TextSize = 10
                t2.TextXAlignment = Enum.TextXAlignment.Left
                t2.TextColor3 = Color3.fromRGB(148, 163, 184)
                t2.Text = sub
                t2.ZIndex = 9
                t2.Parent = c

                local b = Instance.new("TextButton")
                b.Size = UDim2.new(0, 92, 0, 34)
                b.Position = UDim2.new(1, -100, 0.5, -17)
                b.BackgroundColor3 = currentTheme.accent
                b.TextColor3 = Color3.fromRGB(4, 15, 28)
                b.Font = Enum.Font.GothamBlack
                b.TextSize = 11
                b.Text = btnTxt
                b.ZIndex = 9
                b.Parent = c
                round(b, 8)
                b.MouseButton1Click:Connect(function() onClick(b) end)
            end

            addToggleCard(
                tr("❄️ FlowOp Low-CPU & Fix Lag 0°C", "❄️ FlowOp Low-CPU & Fix Lag 0°C"),
                tr("Tắt bóng đổ, sương mù, hạt hiệu ứng & mở khóa 120 FPS", "Strip shadows, fog, particles & unlock 120 FPS cap"),
                fpsState.lowCpu and tr("✓ Đã Bật", "✓ Active") or tr("⚡ Kích Hoạt", "⚡ Boost"),
                function(btn)
                    applyFlowOpRobloxFpsBoost()
                    btn.Text = tr("✓ Đã Bật", "✓ Active")
                end
            )

            addToggleCard(
                tr("🛡️ Chống Văng AFK 20 Phút (Treo Đêm)", "🛡️ Anti-AFK 24/7 Idle Protection"),
                tr("Tự động giữ kết nối không bị Roblox kick khi treo farm", "Prevents 20-minute idle disconnect during overnight farm"),
                fpsState.antiAfk and tr("🟢 Đang Bật", "🟢 ON") or tr("⚪ Đang Tắt", "⚪ OFF"),
                function(btn)
                    setAntiAfk(not fpsState.antiAfk)
                    btn.Text = fpsState.antiAfk and tr("🟢 Đang Bật", "🟢 ON") or tr("⚪ Đang Tắt", "⚪ OFF")
                end
            )

        elseif activeTab == "account" then
            local Info = Instance.new("TextLabel")
            Info.Size = UDim2.new(1, -24, 0, 96)
            Info.Position = UDim2.new(0, 12, 0, 12)
            Info.BackgroundTransparency = 1
            Info.Font = Enum.Font.GothamMedium
            Info.TextSize = 12
            Info.TextWrapped = true
            Info.TextXAlignment = Enum.TextXAlignment.Left
            Info.TextYAlignment = Enum.TextYAlignment.Top
            Info.TextColor3 = Color3.fromRGB(226, 232, 240)
            Info.Text = (authData.tier == "VIP" and "👑 FlowFruit VIP Keyless\n" or "🔑 ZenoHub Free 24h Key\n")
                .. "• Plan: " .. tostring(authData.planName or "Active") .. "\n"
                .. "• Key: " .. tostring(authData.key or "") .. "\n"
                .. "• Theme: " .. tostring(currentTheme.heroTitle)
            Info.ZIndex = 8
            Info.Parent = Panel

            local BtnChange = Instance.new("TextButton")
            BtnChange.Size = UDim2.new(0, 180, 0, 36)
            BtnChange.Position = UDim2.new(0, 12, 0, 122)
            BtnChange.BackgroundColor3 = Color3.fromRGB(58, 22, 34)
            BtnChange.TextColor3 = Color3.fromRGB(253, 164, 175)
            BtnChange.Font = Enum.Font.GothamBold
            BtnChange.TextSize = 11.5
            BtnChange.Text = tr("🔄 Đổi Mã Key / Nâng VIP", "🔄 Change Key / Upgrade VIP")
            BtnChange.ZIndex = 8
            BtnChange.Parent = Panel
            round(BtnChange, 9)
            BtnChange.MouseButton1Click:Connect(function()
                currentAuthData = nil
                renderKeyView()
            end)
        end
    end

    renderPanelContent()
end

-- Quick Theme Cycling Button on TopBar (works even on Key Screen!)
ThemeQuickBtn.MouseButton1Click:Connect(function()
    local nextIdx = 1
    for i, th in ipairs(THEMES) do
        if th.id == currentTheme.id then
            nextIdx = (i % #THEMES) + 1
            break
        end
    end
    applyTheme(THEMES[nextIdx])
    if currentAuthData then renderHubView(currentAuthData) else renderKeyView() end
end)

LangBtn.MouseButton1Click:Connect(function()
    isVi = not isVi
    LangBtn.Text = isVi and "EN" or "VI"
    if currentAuthData then renderHubView(currentAuthData) else renderKeyView() end
end)

-- Boot Theme + Smooth Entrance Animation
applyTheme(currentTheme)
tween(MainScale, 0.36, { Scale = 1 }, Enum.EasingStyle.Back, Enum.EasingDirection.Out)

local saved = safeReadKey()
if #saved >= 6 then
    renderKeyView(tr("⏳ Đang tự đăng nhập bằng Key đã lưu...", "⏳ Auto-signing in with saved Key..."))
    task.spawn(function()
        local ok, data, err = verifyKeyRemote(saved)
        if ok and data then
            currentAuthData = data
            renderHubView(data)
        else
            renderKeyView(err)
        end
    end)
else
    renderKeyView()
end
