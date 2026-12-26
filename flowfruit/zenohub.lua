--[[
  ====================================================================
  ZENOHUB × FLOWFRUIT OFFICIAL MULTI-GAME LOADER v2.0 (VI / EN AUTO)
  - Supports: Blox Fruits (Xmas Update + Auto Lv.3000 + Kaitun + Leviathan),
              Fisch, Dead Rails, Blue Lock Rivals, TSB, Steal An Egg
  - Auth: Free 24h Key (ZH24-...) via FlowFruit OR Instant 0s VIP Keyless (FFVIP-...)
  - Auto-saves verified key in workspace ("zenohub_key.txt") across server hops!
  ====================================================================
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
local LocalPlayer = Players.LocalPlayer

local API_BASE = "https://bio-seven-nu.vercel.app/api/flowfruit"
local GET_KEY_URL_VI = "https://zslowcuong.github.io/bio/flowfruit/?script=zenohub-loader"
local GET_KEY_URL_EN = "https://zslowcuong.github.io/bio/flowfruit/?script=zenohub-loader&lang=en"
local VIP_URL_VI = "https://zslowcuong.github.io/bio/flowfruit/#vip"
local VIP_URL_EN = "https://zslowcuong.github.io/bio/flowfruit/?lang=en#vip"
local KEY_FILE = "zenohub_flowfruit_key.txt"

-- Detect VI / EN automatically
local isVi = false
pcall(function()
    local loc = string.lower(tostring(LocalizationService.RobloxLocaleId or ""))
    local sys = string.lower(tostring(LocalizationService.SystemLocaleId or ""))
    if string.find(loc, "vi") or string.find(sys, "vi") then
        isVi = true
    end
end)
if getgenv().ZenoHubLang == "vi" then isVi = true end
if getgenv().ZenoHubLang == "en" then isVi = false end

local function tr(vi, en)
    return isVi and vi or en
end

local function safeReadKey()
    if getgenv().Key and tostring(getgenv().Key) ~= "" then
        return tostring(getgenv().Key)
    end
    local ok, content = pcall(function()
        if isfile and readfile and isfile(KEY_FILE) then
            return readfile(KEY_FILE)
        end
        return ""
    end)
    return (ok and content) and tostring(content):gsub("%s+", "") or ""
end

local function safeSaveKey(k)
    pcall(function()
        if writefile then writefile(KEY_FILE, tostring(k)) end
    end)
end

local function safeCopy(str)
    local copied = false
    pcall(function()
        local fn = setclipboard or toclipboard or (Clipboard and Clipboard.set)
        if fn then
            fn(str)
            copied = true
        end
    end)
    return copied
end

local function getDeviceHwid()
    local hw = ""
    pcall(function()
        if gethwid then hw = tostring(gethwid()) end
    end)
    if hw == "" then
        pcall(function()
            hw = tostring(game:GetService("RbxAnalyticsService"):GetClientId())
        end)
    end
    if hw == "" and LocalPlayer then
        hw = "UID_" .. tostring(LocalPlayer.UserId)
    end
    return hw
end

local function httpGetRaw(url)
    local ok, res = pcall(function()
        return game:HttpGet(url)
    end)
    if ok and res and #res > 0 then return res end
    local req = (syn and syn.request) or (http and http.request) or http_request or request
    if req then
        local ok2, resp = pcall(function()
            return req({ Url = url, Method = "GET" })
        end)
        if ok2 and resp and resp.Body then return resp.Body end
    end
    return nil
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
    local ok, data = pcall(function()
        return HttpService:JSONDecode(body)
    end)
    if not ok or type(data) ~= "table" then
        return false, nil, tr("Phản hồi máy chủ không hợp lệ!", "Invalid server response!")
    end
    if data.valid then
        safeSaveKey(clean)
        return true, data, nil
    end
    return false, nil, tostring(data.error or tr("Mã Key không hợp lệ hoặc đã hết hạn!", "Invalid or expired Key!"))
end

-- Resolve safe GUI parent
local function getGuiParent()
    local target = nil
    pcall(function()
        if gethui then target = gethui() end
    end)
    if not target then
        pcall(function()
            target = game:GetService("CoreGui")
        end)
    end
    if not target and LocalPlayer then
        target = LocalPlayer:WaitForChild("PlayerGui")
    end
    return target
end

local guiParent = getGuiParent()
pcall(function()
    for _, c in ipairs(guiParent:GetChildren()) do
        if c.Name == "ZenoHubFlowFruitUI" then c:Destroy() end
    end
end)

local ScreenGui = Instance.new("ScreenGui")
ScreenGui.Name = "ZenoHubFlowFruitUI"
ScreenGui.ResetOnSpawn = false
ScreenGui.ZIndexBehavior = Enum.ZIndexBehavior.Sibling
ScreenGui.Parent = guiParent

local function round(inst, r)
    local c = Instance.new("UICorner")
    c.CornerRadius = UDim.new(0, r)
    c.Parent = inst
    return c
end

local function stroke(inst, col, th)
    local s = Instance.new("UIStroke")
    s.Color = col
    s.Thickness = th or 1.2
    s.Parent = inst
    return s
end

local function makeDraggable(frame, dragHandle)
    local dragging, dragInput, dragStart, startPos
    dragHandle.InputBegan:Connect(function(input)
        if input.UserInputType == Enum.UserInputType.MouseButton1 or input.UserInputType == Enum.UserInputType.Touch then
            dragging = true
            dragStart = input.Position
            startPos = frame.Position
            input.Changed:Connect(function()
                if input.UserInputState == Enum.UserInputState.End then dragging = false end
            end)
        end
    end)
    dragHandle.InputChanged:Connect(function(input)
        if input.UserInputType == Enum.UserInputType.MouseMovement or input.UserInputType == Enum.UserInputType.Touch then
            dragInput = input
        end
    end)
    UserInputService.InputChanged:Connect(function(input)
        if input == dragInput and dragging then
            local delta = input.Position - dragStart
            frame.Position = UDim2.new(startPos.X.Scale, startPos.X.Offset + delta.X, startPos.Y.Scale, startPos.Y.Offset + delta.Y)
        end
    end)
end

-- Floating Toggle Pill
local FloatBtn = Instance.new("TextButton")
FloatBtn.Size = UDim2.new(0, 108, 0, 34)
FloatBtn.Position = UDim2.new(0, 16, 0.5, -17)
FloatBtn.BackgroundColor3 = Color3.fromRGB(11, 20, 38)
FloatBtn.TextColor3 = Color3.fromRGB(54, 226, 198)
FloatBtn.Font = Enum.Font.GothamBold
FloatBtn.TextSize = 12
FloatBtn.Text = "⚡ ZenoHub"
FloatBtn.Visible = false
FloatBtn.Parent = ScreenGui
round(FloatBtn, 17)
stroke(FloatBtn, Color3.fromRGB(56, 189, 248), 1.5)
makeDraggable(FloatBtn, FloatBtn)

-- Main Window
local Main = Instance.new("Frame")
Main.Size = UDim2.new(0, 470, 0, 315)
Main.Position = UDim2.new(0.5, -235, 0.5, -157)
Main.BackgroundColor3 = Color3.fromRGB(9, 15, 28)
Main.BorderSizePixel = 0
Main.Parent = ScreenGui
round(Main, 16)
stroke(Main, Color3.fromRGB(56, 189, 248), 1.5)

getgenv().ZenoHubToggle = function()
    Main.Visible = not Main.Visible
    FloatBtn.Visible = not Main.Visible
end
FloatBtn.MouseButton1Click:Connect(function()
    Main.Visible = true
    FloatBtn.Visible = false
end)

-- Top Bar
local TopBar = Instance.new("Frame")
TopBar.Size = UDim2.new(1, 0, 0, 42)
TopBar.BackgroundColor3 = Color3.fromRGB(14, 24, 44)
TopBar.BorderSizePixel = 0
TopBar.Parent = Main
round(TopBar, 16)
makeDraggable(Main, TopBar)

local TitleLbl = Instance.new("TextLabel")
TitleLbl.Size = UDim2.new(1, -120, 1, 0)
TitleLbl.Position = UDim2.new(0, 14, 0, 0)
TitleLbl.BackgroundTransparency = 1
TitleLbl.Font = Enum.Font.GothamBlack
TitleLbl.TextSize = 14
TitleLbl.TextXAlignment = Enum.TextXAlignment.Left
TitleLbl.TextColor3 = Color3.fromRGB(248, 250, 252)
TitleLbl.Text = "⚡ ZenoHub × FlowFruit v2.0"
TitleLbl.Parent = TopBar

local LangToggle = Instance.new("TextButton")
LangToggle.Size = UDim2.new(0, 48, 0, 26)
LangToggle.Position = UDim2.new(1, -118, 0.5, -13)
LangToggle.BackgroundColor3 = Color3.fromRGB(20, 36, 62)
LangToggle.Font = Enum.Font.GothamBold
LangToggle.TextSize = 11
LangToggle.TextColor3 = Color3.fromRGB(125, 211, 252)
LangToggle.Text = isVi and "EN" or "VI"
LangToggle.Parent = TopBar
round(LangToggle, 8)

local MinBtn = Instance.new("TextButton")
MinBtn.Size = UDim2.new(0, 28, 0, 26)
MinBtn.Position = UDim2.new(1, -64, 0.5, -13)
MinBtn.BackgroundColor3 = Color3.fromRGB(24, 38, 62)
MinBtn.Font = Enum.Font.GothamBold
MinBtn.TextSize = 13
MinBtn.TextColor3 = Color3.fromRGB(226, 232, 240)
MinBtn.Text = "—"
MinBtn.Parent = TopBar
round(MinBtn, 8)
MinBtn.MouseButton1Click:Connect(function()
    Main.Visible = false
    FloatBtn.Visible = true
end)

local CloseBtn = Instance.new("TextButton")
CloseBtn.Size = UDim2.new(0, 28, 0, 26)
CloseBtn.Position = UDim2.new(1, -32, 0.5, -13)
CloseBtn.BackgroundColor3 = Color3.fromRGB(68, 16, 30)
CloseBtn.Font = Enum.Font.GothamBold
CloseBtn.TextSize = 12
CloseBtn.TextColor3 = Color3.fromRGB(253, 164, 175)
CloseBtn.Text = "✕"
CloseBtn.Parent = TopBar
round(CloseBtn, 8)
CloseBtn.MouseButton1Click:Connect(function()
    getgenv().ZenoHubLoaded = false
    ScreenGui:Destroy()
end)

local Body = Instance.new("Frame")
Body.Size = UDim2.new(1, -24, 1, -54)
Body.Position = UDim2.new(0, 12, 0, 48)
Body.BackgroundTransparency = 1
Body.Parent = Main

local currentAuthData = nil
local renderKeyView, renderHubView

renderKeyView = function(initialMsg)
    Body:ClearAllChildren()

    local Sub = Instance.new("TextLabel")
    Sub.Size = UDim2.new(1, 0, 0, 38)
    Sub.BackgroundTransparency = 1
    Sub.Font = Enum.Font.GothamMedium
    Sub.TextSize = 12
    Sub.TextWrapped = true
    Sub.TextColor3 = Color3.fromRGB(148, 163, 184)
    Sub.Text = tr(
        "Nhập mã Key 24h miễn phí (ZH24-...) lấy trên FlowFruit hoặc mã VIP Keyless (FFVIP-...) để mở toàn bộ kho Script!",
        "Enter your Free 24h Key (ZH24-...) from FlowFruit or VIP Keyless code (FFVIP-...) to unlock the Multi-Game Script Hub!"
    )
    Sub.Parent = Body

    local KeyBox = Instance.new("TextBox")
    KeyBox.Size = UDim2.new(1, 0, 0, 40)
    KeyBox.Position = UDim2.new(0, 0, 0, 46)
    KeyBox.BackgroundColor3 = Color3.fromRGB(15, 25, 45)
    KeyBox.TextColor3 = Color3.fromRGB(54, 226, 198)
    KeyBox.PlaceholderColor3 = Color3.fromRGB(100, 116, 139)
    KeyBox.PlaceholderText = tr("Dán mã ZH24-XXXX... hoặc FFVIP-XXXX... vào đây", "Paste ZH24-XXXX... or FFVIP-XXXX... here")
    KeyBox.Text = safeReadKey()
    KeyBox.Font = Enum.Font.Code
    KeyBox.TextSize = 13
    KeyBox.ClearTextOnFocus = false
    KeyBox.Parent = Body
    round(KeyBox, 10)
    stroke(KeyBox, Color3.fromRGB(56, 189, 248), 1)

    local StatusLbl = Instance.new("TextLabel")
    StatusLbl.Size = UDim2.new(1, 0, 0, 26)
    StatusLbl.Position = UDim2.new(0, 0, 0, 92)
    StatusLbl.BackgroundTransparency = 1
    StatusLbl.Font = Enum.Font.GothamBold
    StatusLbl.TextSize = 11.5
    StatusLbl.TextColor3 = Color3.fromRGB(251, 191, 36)
    StatusLbl.Text = initialMsg or ""
    StatusLbl.Parent = Body

    local BtnVerify = Instance.new("TextButton")
    BtnVerify.Size = UDim2.new(1, 0, 0, 40)
    BtnVerify.Position = UDim2.new(0, 0, 0, 124)
    BtnVerify.BackgroundColor3 = Color3.fromRGB(16, 185, 129)
    BtnVerify.TextColor3 = Color3.fromRGB(4, 19, 34)
    BtnVerify.Font = Enum.Font.GothamBlack
    BtnVerify.TextSize = 13
    BtnVerify.Text = tr("⚡ KIỂM TRA KEY & MỞ MENU", "⚡ VERIFY KEY & OPEN HUB")
    BtnVerify.Parent = Body
    round(BtnVerify, 10)

    local BtnGetKey = Instance.new("TextButton")
    BtnGetKey.Size = UDim2.new(0.49, 0, 0, 38)
    BtnGetKey.Position = UDim2.new(0, 0, 0, 174)
    BtnGetKey.BackgroundColor3 = Color3.fromRGB(18, 36, 64)
    BtnGetKey.TextColor3 = Color3.fromRGB(125, 211, 252)
    BtnGetKey.Font = Enum.Font.GothamBold
    BtnGetKey.TextSize = 12
    BtnGetKey.Text = tr("🔑 Lấy Key 24h (Copy Link)", "🔑 Get 24h Key (Copy URL)")
    BtnGetKey.Parent = Body
    round(BtnGetKey, 10)
    stroke(BtnGetKey, Color3.fromRGB(56, 189, 248), 1)

    local BtnVip = Instance.new("TextButton")
    BtnVip.Size = UDim2.new(0.49, 0, 0, 38)
    BtnVip.Position = UDim2.new(0.51, 0, 0, 174)
    BtnVip.BackgroundColor3 = Color3.fromRGB(58, 32, 12)
    BtnVip.TextColor3 = Color3.fromRGB(253, 230, 138)
    BtnVip.Font = Enum.Font.GothamBold
    BtnVip.TextSize = 12
    BtnVip.Text = tr("👑 VIP Keyless (0 Giây)", "👑 VIP Keyless (No Link)")
    BtnVip.Parent = Body
    round(BtnVip, 10)
    stroke(BtnVip, Color3.fromRGB(245, 158, 11), 1)

    local Foot = Instance.new("TextLabel")
    Foot.Size = UDim2.new(1, 0, 0, 24)
    Foot.Position = UDim2.new(0, 0, 0, 222)
    Foot.BackgroundTransparency = 1
    Foot.Font = Enum.Font.Gotham
    Foot.TextSize = 10.5
    Foot.TextColor3 = Color3.fromRGB(100, 116, 139)
    Foot.Text = tr("Key tự lưu 24 giờ • Hỗ trợ Blox Fruits, Fisch, Dead Rails, Blue Lock, TSB", "Auto-saves for 24h • Blox Fruits, Fisch, Dead Rails, Blue Lock, TSB")
    Foot.Parent = Body

    BtnGetKey.MouseButton1Click:Connect(function()
        local url = isVi and GET_KEY_URL_VI or GET_KEY_URL_EN
        if safeCopy(url) then
            StatusLbl.TextColor3 = Color3.fromRGB(74, 222, 128)
            StatusLbl.Text = tr("✓ Đã copy link lấy Key 24h! Mở trình duyệt dán link để nhận Key.", "✓ Copied 24h Key link! Paste it in your browser to get your Key.")
        else
            KeyBox.Text = url
            StatusLbl.Text = tr("Hãy copy đường dẫn trong ô trên mở trình duyệt!", "Copy the URL in the box above and open it in your browser!")
        end
    end)

    BtnVip.MouseButton1Click:Connect(function()
        local url = isVi and VIP_URL_VI or VIP_URL_EN
        if safeCopy(url) then
            StatusLbl.TextColor3 = Color3.fromRGB(253, 224, 71)
            StatusLbl.Text = tr("✓ Đã copy link VIP Keyless! Mở trình duyệt để nhận VIP tự động 5s.", "✓ Copied VIP Keyless URL! Paste in browser for instant unlock.")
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
    Body:ClearAllChildren()
    local scripts = type(authData.scripts) == "table" and authData.scripts or {}
    local selectedGame = "ALL"

    local TierBanner = Instance.new("TextLabel")
    TierBanner.Size = UDim2.new(1, 0, 0, 26)
    TierBanner.BackgroundColor3 = authData.tier == "VIP" and Color3.fromRGB(46, 32, 10) or Color3.fromRGB(10, 42, 34)
    TierBanner.TextColor3 = authData.tier == "VIP" and Color3.fromRGB(253, 230, 138) or Color3.fromRGB(110, 231, 183)
    TierBanner.Font = Enum.Font.GothamBold
    TierBanner.TextSize = 11
    TierBanner.Text = (authData.tier == "VIP" and "👑 VIP KEYLESS ACTIVE • " or "✓ 24H KEY ACTIVE • ") .. tostring(authData.planName or "")
    TierBanner.Parent = Body
    round(TierBanner, 8)

    -- Game Filter Bar
    local FilterScroll = Instance.new("ScrollingFrame")
    FilterScroll.Size = UDim2.new(1, 0, 0, 30)
    FilterScroll.Position = UDim2.new(0, 0, 0, 32)
    FilterScroll.BackgroundTransparency = 1
    FilterScroll.ScrollBarThickness = 2
    FilterScroll.CanvasSize = UDim2.new(0, 680, 0, 30)
    FilterScroll.Parent = Body

    local FilterLayout = Instance.new("UIListLayout")
    FilterLayout.FillDirection = Enum.FillDirection.Horizontal
    FilterLayout.Padding = UDim.new(0, 6)
    FilterLayout.Parent = FilterScroll

    -- Scripts List
    local ListScroll = Instance.new("ScrollingFrame")
    ListScroll.Size = UDim2.new(1, 0, 1, -70)
    ListScroll.Position = UDim2.new(0, 0, 0, 68)
    ListScroll.BackgroundTransparency = 1
    ListScroll.ScrollBarThickness = 4
    ListScroll.Parent = Body

    local ListLayout = Instance.new("UIListLayout")
    ListLayout.Padding = UDim.new(0, 7)
    ListLayout.Parent = ListScroll

    local games = { "ALL" }
    local seenG = { ALL = true }
    for _, s in ipairs(scripts) do
        local g = tostring(s.game or "Roblox")
        if not seenG[g] then
            seenG[g] = true
            table.insert(games, g)
        end
    end

    local populateList
    populateList = function()
        FilterScroll:ClearAllChildren()
        local fl = Instance.new("UIListLayout")
        fl.FillDirection = Enum.FillDirection.Horizontal
        fl.Padding = UDim.new(0, 6)
        fl.Parent = FilterScroll

        for _, g in ipairs(games) do
            local chip = Instance.new("TextButton")
            local active = (selectedGame == g)
            local label = (g == "ALL") and tr("🔥 Tất cả", "🔥 All Games") or g
            chip.Size = UDim2.new(0, math.max(76, #label * 7 + 16), 0, 26)
            chip.BackgroundColor3 = active and Color3.fromRGB(56, 189, 248) or Color3.fromRGB(18, 30, 52)
            chip.TextColor3 = active and Color3.fromRGB(4, 19, 34) or Color3.fromRGB(226, 232, 240)
            chip.Font = Enum.Font.GothamBold
            chip.TextSize = 11
            chip.Text = label
            chip.Parent = FilterScroll
            round(chip, 13)
            chip.MouseButton1Click:Connect(function()
                selectedGame = g
                populateList()
            end)
        end

        ListScroll:ClearAllChildren()
        local ll = Instance.new("UIListLayout")
        ll.Padding = UDim.new(0, 7)
        ll.Parent = ListScroll

        local count = 0
        for _, s in ipairs(scripts) do
            if selectedGame == "ALL" or tostring(s.game) == selectedGame then
                count = count + 1
                local row = Instance.new("Frame")
                row.Size = UDim2.new(1, -6, 0, 52)
                row.BackgroundColor3 = Color3.fromRGB(14, 24, 44)
                row.Parent = ListScroll
                round(row, 10)
                stroke(row, Color3.fromRGB(30, 58, 95), 1)

                local tLbl = Instance.new("TextLabel")
                tLbl.Size = UDim2.new(1, -108, 0, 24)
                tLbl.Position = UDim2.new(0, 10, 0, 5)
                tLbl.BackgroundTransparency = 1
                tLbl.Font = Enum.Font.GothamBold
                tLbl.TextSize = 12
                tLbl.TextXAlignment = Enum.TextXAlignment.Left
                tLbl.TextTruncate = Enum.TextTruncate.AtEnd
                tLbl.TextColor3 = Color3.fromRGB(248, 250, 252)
                tLbl.Text = isVi and tostring(s.titleVi or s.titleEn) or tostring(s.titleEn or s.titleVi)
                tLbl.Parent = row

                local gLbl = Instance.new("TextLabel")
                gLbl.Size = UDim2.new(1, -108, 0, 18)
                gLbl.Position = UDim2.new(0, 10, 0, 28)
                gLbl.BackgroundTransparency = 1
                gLbl.Font = Enum.Font.GothamMedium
                gLbl.TextSize = 10.5
                gLbl.TextXAlignment = Enum.TextXAlignment.Left
                gLbl.TextColor3 = Color3.fromRGB(54, 226, 198)
                gLbl.Text = "🎮 " .. tostring(s.game) .. (s.badge and ("  •  " .. tostring(s.badge)) or "")
                gLbl.Parent = row

                local runBtn = Instance.new("TextButton")
                runBtn.Size = UDim2.new(0, 86, 0, 34)
                runBtn.Position = UDim2.new(1, -96, 0.5, -17)
                runBtn.BackgroundColor3 = Color3.fromRGB(16, 185, 129)
                runBtn.TextColor3 = Color3.fromRGB(4, 19, 34)
                runBtn.Font = Enum.Font.GothamBlack
                runBtn.TextSize = 11.5
                runBtn.Text = tr("▶ Chạy", "▶ Run")
                runBtn.Parent = row
                round(runBtn, 8)

                runBtn.MouseButton1Click:Connect(function()
                    runBtn.Text = "⏳..."
                    task.spawn(function()
                        local raw = httpGetRaw(tostring(s.loaderUrl))
                        if raw then
                            Main.Visible = false
                            FloatBtn.Visible = true
                            local fn = loadstring(raw)
                            if fn then pcall(fn) end
                        end
                        runBtn.Text = tr("▶ Chạy", "▶ Run")
                    end)
                end)
            end
        end
        ListScroll.CanvasSize = UDim2.new(0, 0, 0, count * 59 + 10)
    end

    populateList()
end

LangToggle.MouseButton1Click:Connect(function()
    isVi = not isVi
    LangToggle.Text = isVi and "EN" or "VI"
    if currentAuthData then
        renderHubView(currentAuthData)
    else
        renderKeyView()
    end
end)

-- Auto-verify saved key on launch!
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
