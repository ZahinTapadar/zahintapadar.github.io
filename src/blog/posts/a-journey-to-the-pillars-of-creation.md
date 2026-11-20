---
title: A Journey to the Pillars of Creation
subtitle: an interactive flight to the Eagle Nebula, with the physics worked out on the way
date: 2026-11-20
tags: physics, astronomy, relativity, webgl, three.js, explorable
project: /writeups/pillars-of-creation/index.html
demo_cmd: ./fly-to-the-pillars
demo_note: 19 live scenes · scroll inside, or open full screen
repo: https://github.com/ZahinTapadar/schwarzschild-lab
description: An explorable essay on the Pillars of Creation in the Eagle Nebula. Ray-marched dust, ionisation fronts, collapsing cores, a 1 g relativistic flight and a cockpit at 99.99% of light speed, all computed live from NASA, ESA and ESO data.
cover: /writeups/pillars-of-creation/cover.webp
---

Three columns of cold gas stand in the Eagle Nebula, about 5,700 light-years away. Hubble photographed them in 1995 and again in 2014; Webb looked in 2022 and saw straight through them. This write-up asks what you would need to know to understand that picture properly, and then flies you there.

It is an interactive essay rather than a post. Every figure is a live scene that plays on its own: Three.js, hand-written GLSL, and the physics in the code comments. Run it below, or open it full screen, which reads better.

::demo

> How big are the pillars, what carved them, why does infrared see through them, how long do they have left, and what would it take to go and look?

## What is inside

- **Where to look:** a sky tour from the naked eye down to a telescope eyepiece, then a 50-second flight from Earth out to the Eagle with its light streaming back to us, and Gaia's parallax measurement in 3D.
- **Light from atoms:** a hydrogen atom cascading and firing photons onto a spectrum, the Hubble palette on a ray-marched nebula, and a Monte Carlo of starlight losing its blue to dust.
- **Carved by starlight:** the cluster switching on and blowing its Strömgren bubble, a pillar head boiling away at about 17 solar masses per million years, and a GPU simulation that grows pillars in the shadows of dense cores.
- **A cradle and a clock:** a clump fragmenting into Jeans-mass cores that collapse, spin up and launch jets, and the race between the eroding front and the forming stars, ending in the cluster's first supernova.
- **Getting there:** a 1 g voyage that takes 16.8 years on the ship and 5,677 on Earth, a cockpit at γ ≈ 2,900 with exact aberration and Doppler shift, and the Milky Way redrawn in ship time.
- **Arrival:** the three pillars one behind another in 3D, a flight from Earth straight through a pillar's head, and what your eye would actually see when you got there.

## How it was built

The volumetric pillars are one ray-marched shader shared by many scenes: signed-distance capsules with fractal noise for the gas, one shadow probe toward the cluster to decide which surfaces glow, and a dust opacity that follows the extinction law, so at 4.4 µm the columns turn translucent for the same reason they do in Webb's image. Every 3D scene draws through one shared WebGL renderer, only the scene most in view renders, and each one lowers its own resolution to hold the frame rate.

The numbers come from one fact sheet: a distance of 1.74 kpc from Gaia (Kuhn et al. 2019), about 7 × 10⁴⁹ ionising photons per second from NGC 6611, roughly 300 solar masses of gas in the pillars (Karim et al. 2023), and a mass-loss rate of about 70 solar masses per million years (McLeod et al. 2015). Each section ends with its sources.

The format is borrowed from Bartosz Ciechanowski's explorable essays, and the travel section takes its cues from The Overview Effekt's *Time Dilation Visualized*. The synthetic six-instrument images near the end come from the [Multiwavelength Survey](/blog/pillars-and-superclusters-in-every-band/).
