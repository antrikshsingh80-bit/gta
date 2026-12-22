CRIME CITY — open-world GTA-style game (Three.js r160)
=======================================================

HOW TO RUN (any local web server is required — ES modules can't
load from a plain file:// double-click):

  1. Unzip this folder anywhere.
  2. Open a terminal in the "crimecity" folder and run ONE of:

        python3 -m http.server 8080
        # or:  npx serve .
        # or:  php -S localhost:8080

  3. Open http://localhost:8080 in the browser.
  4. Click PLAY.

CONTROLS
  WASD ......... move            RMB ....... aim
  Shift ........ sprint           LMB ....... shoot
  Space ........ jump/handbrake  R ......... reload
  F ............ enter/exit car   E ......... interact / save
  Wheel ........ cycle weapons    M ......... map
  Esc .......... pause           G ......... grenade

NOTES
  * Vehicles use Kenney Car Kit models (CC0) under assets/cars/;
    everything else (city, textures, characters, weapons) is
    generated procedurally at runtime — fully offline after load.
  * The original single-file build is a separate file:
    index.html (double-click works, no server needed).
