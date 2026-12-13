/** Tailwind theme generated from the Stitch design system (design_system.md). Colour names keep the Stitch light-* tokens. */
module.exports = {
  "content": [
    "./src/app.html"
  ],
  "theme": {
    "extend": {
      "colors": {
        "success": "#15803D",
        "on-success": "#FFFFFF",
        "success-container": "#DCFCE7",
        "on-success-container": "#14532D",
        "warning": "#B45309",
        "on-warning": "#FFFFFF",
        "warning-container": "#FEF3C7",
        "on-warning-container": "#78350F",
        "light-primary": "#002452",
        "light-on-primary": "#FFFFFF",
        "light-primary-container": "#1B3A6B",
        "light-on-primary-container": "#D7E2FF",
        "light-secondary": "#555E74",
        "light-on-secondary": "#FFFFFF",
        "light-secondary-container": "#D6E0FA",
        "light-on-secondary-container": "#111B2E",
        "light-tertiary": "#3C1E00",
        "light-on-tertiary": "#FFFFFF",
        "light-tertiary-container": "#5B3000",
        "light-on-tertiary-container": "#FFDCC1",
        "light-error": "#BA1A1A",
        "light-on-error": "#FFFFFF",
        "light-error-container": "#FFDAD6",
        "light-on-error-container": "#93000A",
        "light-background": "#FAF9FE",
        "light-on-background": "#1A1B1F",
        "light-surface": "#FAF9FE",
        "light-surface-dim": "#DAD9DE",
        "light-surface-bright": "#FFFFFF",
        "light-surface-container-lowest": "#FFFFFF",
        "light-surface-container-low": "#F4F3F8",
        "light-surface-container": "#EEEDF2",
        "light-surface-container-high": "#E9E7EC",
        "light-surface-container-highest": "#E3E2E7",
        "light-on-surface": "#1A1B1F",
        "light-surface-variant": "#E0E2ED",
        "light-on-surface-variant": "#44474F",
        "light-outline": "#747780",
        "light-outline-variant": "#C4C6D0",
        "light-inverse-surface": "#2F3034",
        "light-inverse-on-surface": "#F1F0F5",
        "light-inverse-primary": "#ACC7FF"
      },
      "borderRadius": {
        "sm": "4px",
        "DEFAULT": "8px",
        "md": "12px",
        "lg": "16px",
        "xl": "24px",
        "full": "9999px"
      },
      "spacing": {
        "gutter-xs": "4px",
        "gutter-sm": "8px",
        "gutter-md": "12px",
        "gutter-lg": "16px",
        "gutter-xl": "24px",
        "section": "32px",
        "page-margin": "16px"
      },
      "fontFamily": {
        "headline": [
          "\"IBM Plex Sans Thai\"",
          "sans-serif"
        ],
        "title": [
          "\"IBM Plex Sans Thai\"",
          "sans-serif"
        ],
        "body": [
          "\"IBM Plex Sans Thai\"",
          "sans-serif"
        ],
        "label": [
          "\"IBM Plex Sans Thai\"",
          "sans-serif"
        ],
        "mono": [
          "\"Red Hat Mono\"",
          "monospace"
        ]
      },
      "fontSize": {
        "headline-lg": [
          "32px",
          {
            "lineHeight": "40px",
            "letterSpacing": "-0.25px",
            "fontWeight": "700"
          }
        ],
        "headline-lg-mobile": [
          "24px",
          {
            "lineHeight": "32px",
            "letterSpacing": "-0.2px",
            "fontWeight": "700"
          }
        ],
        "headline-md": [
          "24px",
          {
            "lineHeight": "32px",
            "letterSpacing": "-0.15px",
            "fontWeight": "600"
          }
        ],
        "headline-sm": [
          "20px",
          {
            "lineHeight": "28px",
            "letterSpacing": "0px",
            "fontWeight": "600"
          }
        ],
        "title-lg": [
          "18px",
          {
            "lineHeight": "26px",
            "letterSpacing": "0px",
            "fontWeight": "600"
          }
        ],
        "title-md": [
          "16px",
          {
            "lineHeight": "24px",
            "letterSpacing": "0px",
            "fontWeight": "600"
          }
        ],
        "title-sm": [
          "14px",
          {
            "lineHeight": "20px",
            "letterSpacing": "0.1px",
            "fontWeight": "600"
          }
        ],
        "body-lg": [
          "16px",
          {
            "lineHeight": "24px",
            "letterSpacing": "0px",
            "fontWeight": "400"
          }
        ],
        "body-md": [
          "14px",
          {
            "lineHeight": "22px",
            "letterSpacing": "0px",
            "fontWeight": "400"
          }
        ],
        "body-sm": [
          "12px",
          {
            "lineHeight": "18px",
            "letterSpacing": "0.1px",
            "fontWeight": "400"
          }
        ],
        "label-lg": [
          "14px",
          {
            "lineHeight": "20px",
            "letterSpacing": "0.1px",
            "fontWeight": "600"
          }
        ],
        "label-md": [
          "12px",
          {
            "lineHeight": "16px",
            "letterSpacing": "0.2px",
            "fontWeight": "600"
          }
        ],
        "label-sm": [
          "11px",
          {
            "lineHeight": "14px",
            "letterSpacing": "0.2px",
            "fontWeight": "500"
          }
        ],
        "mono-md": [
          "14px",
          {
            "lineHeight": "20px",
            "letterSpacing": "0px",
            "fontWeight": "600"
          }
        ],
        "mono-sm": [
          "12px",
          {
            "lineHeight": "16px",
            "letterSpacing": "0.2px",
            "fontWeight": "500"
          }
        ]
      },
      "transitionDuration": {
        "state-change": "100ms",
        "surface-enter": "200ms",
        "surface-exit": "150ms"
      },
      "transitionDelay": {
        "state-change": "0ms",
        "surface-enter": "0ms",
        "surface-exit": "0ms"
      },
      "transitionTimingFunction": {
        "state-change": "ease-out",
        "surface-enter": "cubic-bezier(0.2, 0, 0, 1)",
        "surface-exit": "cubic-bezier(0.3, 0, 1, 1)"
      }
    }
  },
  "plugins": [
    require("@tailwindcss/forms"),
    require("@tailwindcss/container-queries")
  ]
};
