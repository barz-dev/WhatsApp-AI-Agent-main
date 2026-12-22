// Satu komposisi per film. Ganti "film" dengan nama folder film di src/videos/<nama>/.
import React from "react";
import { Composition } from "remotion";
import { FilmShort, FILM_FRAMES, FILM_W, FILM_H } from "./videos/film/Film";

export const RemotionRoot: React.FC = () => (
  <Composition id="Film" component={FilmShort} durationInFrames={FILM_FRAMES} fps={30} width={FILM_W} height={FILM_H} />
);
