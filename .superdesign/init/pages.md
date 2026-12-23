# Page dependency trees

UI files only; `lib/` and `hooks/` imports hold logic and are left out.

## /
Entry: components/home-page.tsx
Dependencies:
- components/cyber-header.tsx
  - components/auth/auth-panel.tsx
- components/workout-cover.tsx
- components/metrics/metrics-tracker.tsx
  - components/metrics/bca-upload.tsx
    - components/metrics/bca-review-sheet.tsx
      - components/ui/sheet.tsx
- components/running/run-session-details.tsx
- components/gym/gym-tracker.tsx
  - components/gym/workout-calendar.tsx
    - components/running/run-session-details.tsx (listed above)
    - components/gym/gym-tracker.tsx (listed above)
    - components/gym/gym-tracker.tsx (listed above)
    - components/gym/workout-session-details.tsx
      - components/gym/gym-tracker.tsx (listed above)
      - components/gym/gym-tracker.tsx (listed above)
      - components/gym/program-version-history.tsx
  - components/gym/workout-explore.tsx
    - components/gym/exercise-video-field.tsx
      - components/gym/exercise-ref-video-link.tsx
    - components/workout-cover.tsx (listed above)
  - components/gym/workout-selector.tsx
    - components/gym/gym-tracker.tsx (listed above)
    - components/gym/gym-tracker.tsx (listed above)
    - components/gym/workout-session-details.tsx (listed above)
  - components/gym/workout-flow.tsx
    - components/gym/exercise-stopwatch.tsx
      - components/media-track-controls.tsx
      - components/always-awake-toggle.tsx
    - components/ui/carousel.tsx
      - components/ui/button.tsx
    - components/gym/gym-tracker.tsx (listed above)
    - components/gym/gym-tracker.tsx (listed above)
    - components/gym/exercise-step.tsx
      - components/gym/gym-tracker.tsx (listed above)
      - components/gym/gym-tracker.tsx (listed above)
      - components/gym/exercise-ref-video-link.tsx (listed above)
      - components/exercise-thumb.tsx
- components/gym/gym-tracker.tsx (listed above)
- components/gym/workout-session-details.tsx (listed above)

## /login
Entry: components/auth/login-screen.tsx
Dependencies:
- none under components/
## /onboarding
Entry: components/onboarding/onboarding-page.tsx
Dependencies:
- components/ui/button.tsx
- components/ui/textarea.tsx
- components/onboarding/bca-upload-step.tsx
  - components/ui/button.tsx (listed above)
- components/onboarding/coach-status.tsx
- components/onboarding/coach-review-panel.tsx
  - components/ui/button.tsx (listed above)
- components/onboarding/plan-draft-preview.tsx
  - components/exercise-thumb.tsx
- components/onboarding/exercise-edit-step.tsx
  - components/ui/button.tsx (listed above)
  - components/ui/sheet.tsx
  - components/exercise-thumb.tsx (listed above)

## /gym
Entry: components/gym/gym-tracker.tsx
Dependencies:
- components/gym/workout-calendar.tsx
  - components/running/run-session-details.tsx
  - components/gym/gym-tracker.tsx (listed above)
  - components/gym/gym-tracker.tsx (listed above)
  - components/gym/workout-session-details.tsx
    - components/gym/gym-tracker.tsx (listed above)
    - components/gym/gym-tracker.tsx (listed above)
    - components/gym/program-version-history.tsx
- components/gym/workout-explore.tsx
  - components/gym/exercise-video-field.tsx
    - components/gym/exercise-ref-video-link.tsx
  - components/workout-cover.tsx
- components/gym/workout-selector.tsx
  - components/gym/gym-tracker.tsx (listed above)
  - components/gym/gym-tracker.tsx (listed above)
  - components/gym/workout-session-details.tsx (listed above)
- components/gym/workout-flow.tsx
  - components/gym/exercise-stopwatch.tsx
    - components/media-track-controls.tsx
    - components/always-awake-toggle.tsx
  - components/ui/carousel.tsx
    - components/ui/button.tsx
  - components/gym/gym-tracker.tsx (listed above)
  - components/gym/gym-tracker.tsx (listed above)
  - components/gym/exercise-step.tsx
    - components/gym/gym-tracker.tsx (listed above)
    - components/gym/gym-tracker.tsx (listed above)
    - components/gym/exercise-ref-video-link.tsx (listed above)
    - components/exercise-thumb.tsx

## /running
Entry: components/running/running-tracker.tsx
Dependencies:
- components/running/running-flow.tsx
  - components/media-track-controls.tsx
  - components/always-awake-toggle.tsx
- components/running/running-plan-builder.tsx

## /metrics
Entry: components/metrics/metrics-tracker.tsx
Dependencies:
- components/metrics/bca-upload.tsx
  - components/metrics/bca-review-sheet.tsx
    - components/ui/sheet.tsx

## /nutrition
Entry: components/nutrition/nutrition-tracker.tsx
Dependencies:
- components/ui/button.tsx
- components/nutrition/daily-rings.tsx
- components/nutrition/food-log-card.tsx
  - components/ui/button.tsx (listed above)
- components/nutrition/add-food-sheet.tsx
  - components/ui/sheet.tsx
  - components/ui/button.tsx (listed above)
  - components/ui/textarea.tsx
- components/nutrition/barcode-scanner-sheet.tsx
  - components/ui/sheet.tsx (listed above)
  - components/ui/button.tsx (listed above)

## /ai-chat
Entry: components/gym/ai-chat/ai-chat-page.tsx
Dependencies:
- components/bottom-dock.tsx
- components/cyber-grid.tsx
- components/gym/ai-chat/coach-assistant-bubble.tsx
  - components/gym/ai-chat/coach-change-cards.tsx
- components/gym/ai-chat/chat-history-sheet.tsx
- components/gym/ai-chat/chat-starters.tsx

## /settings
Entry: components/settings/settings-page.tsx
Dependencies:
- components/settings/screen-header.tsx
- components/settings/settings-home.tsx
  - components/settings/debug.ts
  - components/settings/sections/account-section.tsx
    - components/settings/rows.tsx
      - components/ui/switch.tsx
  - components/settings/sections/appearance-section.tsx
    - components/settings/rows.tsx (listed above)
  - components/settings/sections/data-section.tsx
    - components/settings/rows.tsx (listed above)
  - components/settings/sections/developer-section.tsx
    - components/settings/rows.tsx (listed above)
  - components/settings/sections/workout-section.tsx
    - components/settings/rows.tsx (listed above)
    - components/settings/sub-screens/notifications-screen.tsx
- components/settings/sub-screens/rest-timer-screen.tsx
  - components/settings/rows.tsx (listed above)
- components/settings/sub-screens/sounds-screen.tsx
  - components/ui/slider.tsx
  - components/settings/rows.tsx (listed above)
- components/settings/sub-screens/notifications-screen.tsx (listed above)
- components/settings/sub-screens/theme-screen.tsx
- components/settings/sub-screens/text-size-screen.tsx
- components/settings/sub-screens/backup-screen.tsx
  - components/settings/confirm-row.tsx
- components/settings/sub-screens/history-cleanup-screen.tsx
  - components/settings/confirm-row.tsx (listed above)
  - components/history/use-training-history.ts
    - components/gym/gym-tracker.tsx
      - components/gym/workout-calendar.tsx
        - components/running/run-session-details.tsx
        - components/gym/gym-tracker.tsx (listed above)
        - components/gym/gym-tracker.tsx (listed above)
        - components/gym/workout-session-details.tsx
          - components/gym/gym-tracker.tsx (listed above)
          - components/gym/gym-tracker.tsx (listed above)
          - components/gym/program-version-history.tsx
      - components/gym/workout-explore.tsx
        - components/gym/exercise-video-field.tsx
          - components/gym/exercise-ref-video-link.tsx
        - components/workout-cover.tsx
      - components/gym/workout-selector.tsx
        - components/gym/gym-tracker.tsx (listed above)
        - components/gym/gym-tracker.tsx (listed above)
        - components/gym/workout-session-details.tsx (listed above)
      - components/gym/workout-flow.tsx
        - components/gym/exercise-stopwatch.tsx
          - components/media-track-controls.tsx
          - components/always-awake-toggle.tsx
        - components/ui/carousel.tsx
          - components/ui/button.tsx
        - components/gym/gym-tracker.tsx (listed above)
        - components/gym/gym-tracker.tsx (listed above)
        - components/gym/exercise-step.tsx
          - components/gym/gym-tracker.tsx (listed above)
          - components/gym/gym-tracker.tsx (listed above)
          - components/gym/exercise-ref-video-link.tsx (listed above)
          - components/exercise-thumb.tsx

