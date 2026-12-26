--[[
  ================================================================================
  ZenoTV × FlowFruit Mini Pill v1.0 (Ultra-Lightweight Companion for No-Key Scripts)
  - Attaches discreetly alongside 100% No-Key scripts (zero key wall!)
  - Features:
      1. Live remote broadcast alert from flowfruit/config.json (auto-notify updates)
      2. 1-Tap Launch ZenoHub v3.0 (17 Multi-Game Scripts + 8 FlowOp Anime Themes)
      3. Smart Low-Player Server Hop (Boss / Krampus / Full Moon hunter)
      4. FlowOp Roblox Low-CPU 0°C Fix Lag + 24/7 Anti-AFK
  - Draggable obsidian glass orb using ZenoHub's custom logo + 1-tap close (X)
  ================================================================================
]]

if getgenv().ZenoPillLoaded then return end
getgenv().ZenoPillLoaded = true

local HttpService = game:GetService("HttpService")
local Players = game:GetService("Players")
local TweenService = game:GetService("TweenService")
local TeleportService = game:GetService("TeleportService")
local UserInputService = game:GetService("UserInputService")
local Lighting = game:GetService("Lighting")
local Workspace = game:GetService("Workspace")
local VirtualUser = game:GetService("VirtualUser")
local LocalPlayer = Players.LocalPlayer

local FLOWFRUIT_URL = "https://zslowcuong.github.io/bio/flowfruit/"
local ZENOHUB_URL = "https://zslowcuong.github.io/bio/flowfruit/zenohub.lua"
local CONFIG_URL = "https://zslowcuong.github.io/bio/flowfruit/config.json"
local LOGO_URL = "https://zslowcuong.github.io/bio/zenohub_logo.png"
local ASSET_DIR = "zenohub_flowop_assets"

local function safeCopy(txt)
    if setclipboard then pcall(setclipboard, txt)
    elseif toclipboard then pcall(toclipboard, txt) end
end

local function loadLogoAsync(cb)
    local getAsset = getcustomasset or getsynasset
    if not (getAsset and writefile and isfile) then return end
    task.spawn(function()
        pcall(function()
            if makefolder and isfolder and not isfolder(ASSET_DIR) then makefolder(ASSET_DIR) end
            local p = ASSET_DIR .. "/zenohub_logo.png"
            if not isfile(p) then
                local raw = game:HttpGet(LOGO_URL)
                if raw and #raw > 200 then writefile(p, raw) end
            end
            if isfile(p) then
                local id = getAsset(p)
                if id then cb(id) end
            end
        end)
    end)
end

local function round(inst, r)
    local c = Instance.new("UICorner")
    c.CornerRadius = UDim.new(0, r or 10)
    c.Parent = inst
end

local function stroke(inst, col, thick, trans)
    local s = Instance.new("UIStroke")
    s.Color = col
    s.Thickness = thick or 1.3
    s.Transparency = trans or 0.18
    s.ApplyStrokeMode = Enum.ApplyStrokeMode.Border
    s.Parent = inst
    return s
end

local function makeDraggable(frame, handle)
    local dragging, dragStart, startPos
    handle.InputBegan:Connect(function(inp)
        if inp.UserInputType == Enum.UserInputType.MouseButton1 or inp.UserInputType == Enum.UserInputType.Touch then
            dragging = true
            dragStart = inp.Position
            startPos = frame.Position
            inp.Changed:Connect(function()
                if inp.UserInputState == Enum.UserInputState.End then dragging = false end
            end)
        end
    end)
    UserInputService.InputChanged:Connect(function(inp)
        if dragging and (inp.UserInputType == Enum.UserInputType.MouseMovement or inp.UserInputType == Enum.UserInputType.Touch) then
            local d = inp.Position - dragStart
            frame.Position = UDim2.new(startPos.X.Scale, startPos.X.Offset + d.X, startPos.Y.Scale, startPos.Y.Offset + d.Y)
        end
    end)
end

-- Mount ScreenGui safely
local guiParent = (gethui and gethui()) or game:GetService("CoreGui")
local old = guiParent:FindFirstChild("ZenoTV_MiniPill")
if old then old:Destroy() end

local Gui = Instance.new("ScreenGui")
Gui.Name = "ZenoTV_MiniPill"
Gui.ResetOnSpawn = false
Gui.ZIndexBehavior = Enum.ZIndexBehavior.Sibling
pcall(function() Gui.Parent = guiParent end)
if not Gui.Parent then Gui.Parent = LocalPlayer:WaitForChild("PlayerGui") end

-- Compact Top-Right Floating Pill
local Pill = Instance.new("Frame")
Pill.Size = UDim2.new(0, 136, 0, 34)
Pill.Position = UDim2.new(1, -152, 0, 14)
Pill.BackgroundColor3 = Color3.fromRGB(9, 15, 29)
Pill.BackgroundTransparency = 0.14
Pill.BorderSizePixel = 0
Pill.Parent = Gui
round(Pill, 17)
stroke(Pill, Color3.fromRGB(56, 189, 248), 1.4, 0.15)
makeDraggable(Pill, Pill)

local LogoImg = Instance.new("ImageLabel")
LogoImg.Size = UDim2.new(0, 24, 0, 24)
LogoImg.Position = UDim2.new(0, 5, 0.5, -12)
LogoImg.BackgroundColor3 = Color3.fromRGB(16, 26, 48)
LogoImg.ScaleType = Enum.ScaleType.Crop
LogoImg.Parent = Pill
round(LogoImg, 12)
loadLogoAsync(function(id) LogoImg.Image = id end)

local PillBtn = Instance.new("TextButton")
PillBtn.Size = UDim2.new(1, -56, 1, 0)
PillBtn.Position = UDim2.new(0, 32, 0, 0)
PillBtn.BackgroundTransparency = 1
PillBtn.Font = Enum.Font.GothamBlack
PillBtn.TextSize = 11.5
PillBtn.TextXAlignment = Enum.TextXAlignment.Left
PillBtn.TextColor3 = Color3.fromRGB(224, 242, 254)
PillBtn.Text = "⚡ ZenoTV"
PillBtn.Parent = Pill

local HideBtn = Instance.new("TextButton")
HideBtn.Size = UDim2.new(0, 22, 0, 22)
HideBtn.Position = UDim2.new(1, -26, 0.5, -11)
HideBtn.BackgroundColor3 = Color3.fromRGB(30, 41, 59)
HideBtn.TextColor3 = Color3.fromRGB(148, 163, 184)
HideBtn.Font = Enum.Font.GothamBold
HideBtn.TextSize = 11
HideBtn.Text = "✕"
HideBtn.Parent = Pill
round(HideBtn, 11)

-- Expandable Mini Toolkit Drawer
local Drawer = Instance.new("Frame")
Drawer.Size = UDim2.new(0, 236, 0, 226)
Drawer.Position = UDim2.new(1, -252, 0, 54)
Drawer.BackgroundColor3 = Color3.fromRGB(8, 14, 28)
Drawer.BackgroundTransparency = 0.08
Drawer.BorderSizePixel = 0
Drawer.Visible = false
Drawer.Parent = Gui
round(Drawer, 14)
stroke(Drawer, Color3.fromRGB(56, 189, 248), 1.4, 0.2)
makeDraggable(Drawer, Drawer)

local DTitle = Instance.new("TextLabel")
DTitle.Size = UDim2.new(1, -18, 0, 22)
DTitle.Position = UDim2.new(0, 10, 0, 8)
DTitle.BackgroundTransparency = 1
DTitle.Font = Enum.Font.GothamBlack
DTitle.TextSize = 12
DTitle.TextXAlignment = Enum.TextXAlignment.Left
DTitle.TextColor3 = Color3.fromRGB(56, 189, 248)
DTitle.Text = "⚡ ZenoTV × FlowFruit Utility"
DTitle.Parent = Drawer

local NoticeLbl = Instance.new("TextLabel")
NoticeLbl.Size = UDim2.new(1, -20, 0, 32)
NoticeLbl.Position = UDim2.new(0, 10, 0, 30)
NoticeLbl.BackgroundColor3 = Color3.fromRGB(15, 27, 50)
NoticeLbl.Font = Enum.Font.GothamMedium
NoticeLbl.TextSize = 10
NoticeLbl.TextWrapped = true
NoticeLbl.TextColor3 = Color3.fromRGB(226, 232, 240)
NoticeLbl.Text = "  🎄 Đang chạy bản No Key chính chủ ZenoTV"
NoticeLbl.Parent = Drawer
round(NoticeLbl, 8)

local function addAction(y, bg, txtCol, label, cb)
    local b = Instance.new("TextButton")
    b.Size = UDim2.new(1, -20, 0, 32)
    b.Position = UDim2.new(0, 10, 0, y)
    b.BackgroundColor3 = bg
    b.TextColor3 = txtCol
    b.Font = Enum.Font.GothamBold
    b.TextSize = 11
    b.Text = label
    b.Parent = Drawer
    round(b, 9)
    b.MouseButton1Click:Connect(function() cb(b) end)
    return b
end

-- Action 1: Launch ZenoHub v3.0 (17 Scripts + 8 FlowOp Anime Themes)
addAction(68, Color3.fromRGB(14, 165, 233), Color3.fromRGB(4, 14, 28), "🚀 Mở ZenoHub v3.0 (17 Script + 8 Theme)", function(btn)
    btn.Text = "⏳ Đang nạp ZenoHub v3.0..."
    task.spawn(function()
        local ok = pcall(function()
            loadstring(game:HttpGet(ZENOHUB_URL))()
        end)
        btn.Text = ok and "✓ Đã mở ZenoHub v3.0!" or "⚠️ Lỗi mạng, bấm thử lại"
        task.wait(1.6)
        btn.Text = "🚀 Mở ZenoHub v3.0 (17 Script + 8 Theme)"
    end)
end)

-- Action 2: Smart Low-Player Server Hop
addAction(106, Color3.fromRGB(22, 37, 68), Color3.fromRGB(186, 230, 253), "🔄 Hop Server Ít Người (Săn Boss/Event)", function(btn)
    btn.Text = "🔎 Đang tìm server trống..."
    task.spawn(function()
        local ok = pcall(function()
            local url = ("https://games.roblox.com/v1/games/%d/servers/Public?sortOrder=Asc&limit=50"):format(game.PlaceId)
            local raw = game:HttpGet(url)
            local data = HttpService:JSONDecode(raw)
            if data and data.data then
                for _, srv in ipairs(data.data) do
                    if srv.id ~= game.JobId and tonumber(srv.playing or 99) < tonumber(srv.maxPlayers or 12) and tonumber(srv.playing or 0) >= 1 then
                        btn.Text = "🚀 Đang chuyển server..."
                        TeleportService:TeleportToPlaceInstance(game.PlaceId, srv.id, LocalPlayer)
                        return
                    end
                end
            end
            TeleportService:Teleport(game.PlaceId, LocalPlayer)
        end)
        if not ok then
            btn.Text = "⚠️ Đang thử Hop dự phòng..."
            pcall(function() TeleportService:Teleport(game.PlaceId, LocalPlayer) end)
        end
    end)
end)

-- Action 3: FlowOp Low-CPU 0°C Fix Lag + Anti-AFK
local boosted = false
addAction(144, Color3.fromRGB(16, 48, 44), Color3.fromRGB(110, 231, 183), "❄️ Fix Lag 0°C + Chống Văng AFK 24/7", function(btn)
    if boosted then
        btn.Text = "✓ Fix Lag 0°C & Anti-AFK Đang Bật"
        return
    end
    boosted = true
    pcall(function()
        Lighting.GlobalShadows = false
        Lighting.FogEnd = 9e9
        settings().Rendering.QualityLevel = Enum.QualityLevel.Level01
        for _, v in ipairs(Workspace:GetDescendants()) do
            if v:IsA("ParticleEmitter") or v:IsA("Trail") or v:IsA("Smoke") or v:IsA("Fire") then
                v.Enabled = false
            end
        end
        if setfpscap then pcall(setfpscap, 120) end
    end)
    pcall(function()
        LocalPlayer.Idled:Connect(function()
            VirtualUser:CaptureController()
            VirtualUser:ClickButton2(Vector2.new())
        end)
    end)
    btn.Text = "✓ Đã Bật Fix Lag 0°C + Anti-AFK!"
end)

-- Action 4: Copy FlowFruit Update Link
addAction(182, Color3.fromRGB(40, 26, 56), Color3.fromRGB(253, 230, 138), "📋 Copy Link Cập Nhật FlowFruit (ZenoTV)", function(btn)
    safeCopy(FLOWFRUIT_URL)
    btn.Text = "✓ Đã Copy Link FlowFruit!"
    task.wait(1.6)
    btn.Text = "📋 Copy Link Cập Nhật FlowFruit (ZenoTV)"
end)

PillBtn.MouseButton1Click:Connect(function()
    Drawer.Visible = not Drawer.Visible
    if Drawer.Visible then
        Drawer.Position = UDim2.new(Pill.Position.X.Scale, math.clamp(Pill.Position.X.Offset - 100, -320, 800), Pill.Position.Y.Scale, Pill.Position.Y.Offset + 40)
    end
end)

HideBtn.MouseButton1Click:Connect(function()
    Drawer.Visible = false
    Pill.Visible = false
    getgenv().ZenoPillLoaded = false
end)

-- Fetch live remote announcement from FlowFruit config.json (zero lag, async)
task.spawn(function()
    pcall(function()
        local raw = game:HttpGet(CONFIG_URL .. "?t=" .. tostring(os.time()))
        local cfg = HttpService:JSONDecode(raw)
        if cfg and cfg.zenoBroadcast and #tostring(cfg.zenoBroadcast) > 3 then
            NoticeLbl.Text = "  " .. tostring(cfg.zenoBroadcast)
        end
    end)
end)
