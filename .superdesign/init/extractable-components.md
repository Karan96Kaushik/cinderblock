# Extractable components

## Layout components

## AppHeader
- Source: `components/cyber-header.tsx`
- Category: layout
- Description: Fixed header with round logo, wordmark, AI button and menu button
- Extractable props: showAiButton (boolean, default: true)
- Hardcoded: logo image, wordmark, icons, all CSS

## BottomDock
- Source: `components/bottom-dock.tsx`
- Category: layout
- Description: Floating five-tab dock (Home, Train, Progress, Food, Coach)
- Extractable props: activeItem (string, default: "home")
- Hardcoded: tab labels, icons, all CSS

## Basic components

## MetricTile
- Source: `components/home-page.tsx`
- Category: basic
- Description: Icon, value and label tile
- Extractable props: none
- Hardcoded: icon, CSS

## WeekRing
- Source: `components/home-page.tsx`
- Category: basic
- Description: Weekly completion ring
- Extractable props: none
- Hardcoded: size, stroke, CSS

The app header and dock are signed-in chrome. A public site needs its own header and footer, so neither should be extracted for it.
