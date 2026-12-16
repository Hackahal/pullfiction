local _, addon = ...
local _, version, _, interface = GetBuildInfo()
local build = tonumber(version)
if interface ~= 16001 or not build then return end

local function valid(value)
    if issecretvalue and issecretvalue(value) then return false end
    return type(value) == "number" and value > 0 and value < 1000000 and value % 1 == 0
end

local frame = CreateFrame("Frame")
frame:RegisterEvent("PLAYER_LOGIN")
frame:SetScript("OnEvent", function(self)
    self:UnregisterEvent("PLAYER_LOGIN")
    local db = {}
    if PullFictionDisplaysBuild == build and type(PullFictionDisplaysDB) == "table" then
        for entry, display in pairs(PullFictionDisplaysDB) do
            if valid(entry) and valid(display) then db[entry] = display end
        end
    end
    PullFictionDisplaysDB = db
    PullFictionDisplaysBuild = build

    local queue, queued = {}, {}
    for _, entries in ipairs({addon.extra, addon.entries}) do
        for _, entry in ipairs(entries) do
            if valid(entry) and not db[entry] and not queued[entry] then
                queued[entry] = true
                queue[#queue + 1] = entry
            end
        end
    end
    if #queue == 0 then return end

    local model = CreateFrame("DressUpModel", nil, UIParent)
    model:SetSize(1, 1)
    model:Hide()
    local function lookup(entry)
        -- Clear the previous model before requesting another creature. A
        -- cached display can remain on the frame while a request is pending.
        model:SetDisplayInfo(0)
        model:SetUnit("none")
        if valid(model:GetDisplayInfo()) then return end
        model:SetCreature(entry)
        local display = model:GetDisplayInfo()
        if valid(display) then return display end
    end

    -- Never query while in combat. Retry uncached entries at the back of the
    -- queue and stop completely after three passes. Missing entries get a
    -- fresh opportunity on the next login or reload.
    local cursor, attempts = 1, {}
    local function collect()
        if InCombatLockdown() then
            C_Timer.After(2, collect)
            return
        end
        local entry = queue[cursor]
        local ok, display = pcall(lookup, entry)
        if ok and display then
            db[entry] = display
        else
            attempts[entry] = (attempts[entry] or 0) + 1
            if attempts[entry] < 3 then queue[#queue + 1] = entry end
        end
        cursor = cursor + 1
        if queue[cursor] then
            C_Timer.After(0.25, collect)
        else
            model:ClearModel()
        end
    end
    C_Timer.After(2, collect)
end)
