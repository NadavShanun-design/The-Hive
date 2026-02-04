# Clerk Login Separation - Implementation Plan

## Current State Analysis

### Problem
- Clerk login is embedded in `layout.tsx` (lines 119-144)
- Login UI shows in same window as main app
- Onboarding flow is mixed with authentication
- User wants: **Login window → closes → App window opens**

### Files Affected
1. `/Users/nadavshanun/Downloads/Geo-meet1/meeting-minutes/frontend/src/app/layout.tsx` - Contains embedded Clerk UI
2. `/Users/nadavshanun/Downloads/Geo-meet1/meeting-minutes/frontend/src-tauri/tauri.conf.json` - Window configuration
3. `/Users/nadavshanun/Downloads/Geo-meet1/meeting-minutes/frontend/src-tauri/src/lib.rs` - Rust backend (already has Clerk plugin)

### Current Clerk Setup (Already Correct)
- ✅ Rust backend has `tauri-plugin-clerk` configured (lib.rs:409-412)
- ✅ Publishable key: `pk_test_ZGVzaXJlZC10dW5hLTk3LmNsZXJrLmFjY291bnRzLmRldiQ`
- ✅ Permissions in tauri.conf.json (line 68: `"clerk:default"`)

---

## Implementation Plan

### Phase 1: Backup (Safety First)
✅ Create backups of files before modification

### Phase 2: Create Login Window Configuration
**File:** `tauri.conf.json`

**Changes:**
1. Add `login` window configuration (separate from `main`)
2. Configure `login` window to:
   - Size: 500x650 (optimal for Clerk login)
   - Not resizable initially
   - Centered on screen
   - Hidden `main` window initially (will show after login)

### Phase 3: Create Separate Login Page
**New File:** `/src/app/login/page.tsx`

**Content:**
- Standalone Clerk `<SignIn />` component
- Clean, simple layout
- No sidebar, no app UI
- Success callback triggers window switch

### Phase 4: Add Window Switching Logic (Rust)
**File:** `src-tauri/src/lib.rs`

**Add Tauri Command:**
```rust
#[tauri::command]
async fn handle_login_success(app: AppHandle) -> Result<(), String> {
    // Close login window
    // Show main window
}
```

### Phase 5: Clean Up Main Layout
**File:** `src/app/layout.tsx`

**Remove:**
- Lines 108-144: Clerk login UI loading/signin states
- Lines 38-68: Onboarding checks mixed with auth
- Embedded `<SignIn />` component

**Keep:**
- ClerkProvider wrapper (still needed for auth state)
- Main app layout with sidebar
- Onboarding flow (but separated from auth)

### Phase 6: Update Login Page with Window Switch
**File:** `/src/app/login/page.tsx`

**Add:**
- Call Rust command on successful sign-in
- Handle window switching
- Error handling

### Phase 7: Testing Checklist
1. ✅ Login window opens on app start
2. ✅ Login window is correct size (500x650)
3. ✅ Main window is hidden initially
4. ✅ User can sign in with Clerk
5. ✅ Login window closes after sign-in
6. ✅ Main app window opens after login closes
7. ✅ User sees main app (not login UI)
8. ✅ App functions normally after login
9. ✅ Sign out works (should show login window again)

---

## Critical Success Criteria

1. **Two Separate Windows:** Login and main are completely separate
2. **No Mixed UI:** Login window shows ONLY Clerk, no app UI
3. **Clean Transition:** Login closes → Main opens (no overlap)
4. **Proper Sizing:** Login is login-sized, main is app-sized
5. **No Onboarding Confusion:** Onboarding happens AFTER login, in main app

---

## What Gets DELETED

From `layout.tsx`:
- Lines 108-117: Loading state for Clerk
- Lines 119-144: Embedded SignIn UI render
- Lines 46-68: Mixed onboarding/auth checks (simplify)

These sections overcomplicate the flow by mixing:
- Authentication UI
- Onboarding UI
- Main app UI

All in the same component/window. This is the core problem.

---

## Implementation Order

1. ✅ Backup files
2. Create login window config (tauri.conf.json)
3. Create login page (src/app/login/page.tsx)
4. Add Rust window switching command
5. Clean up layout.tsx
6. Wire up login success → window switch
7. Test thoroughly
8. Verify all functionality

---

## Expected Result

**Before:** App starts → Shows loading → Shows login IN app window → User logs in → Onboarding shows → App shows
**After:** App starts → Login window appears → User logs in → Login closes, Main app opens → Onboarding (if needed) → App ready

Clean, simple, separate.
