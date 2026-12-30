"use client";

import type { ComponentType } from "react";
import { LiquidMetal } from "@/components/reactomega/liquid-metal";
import { ThinFilm } from "@/components/reactomega/thin-film";
import { Caustics } from "@/components/reactomega/caustics";
import { HalftoneGradient } from "@/components/reactomega/halftone-gradient";
import { VolumetricRays } from "@/components/reactomega/volumetric-rays";
import { CurlFlow } from "@/components/reactomega/curl-flow";
import { RefractedGlass } from "@/components/reactomega/refracted-glass";
import { BrushedMetal } from "@/components/reactomega/brushed-metal";
import { MoireWeave } from "@/components/reactomega/moire-weave";
import { VelvetSheen } from "@/components/reactomega/velvet-sheen";
import { TranslucentWax } from "@/components/reactomega/translucent-wax";
import { DiffractionGrating } from "@/components/reactomega/diffraction-grating";

const fill = (C: ComponentType<{ className?: string }>) => function Material() { return <C className="h-full w-full" />; };

export const demos: Record<string, ComponentType> = {
  "liquid-metal": fill(LiquidMetal),
  "thin-film": fill(ThinFilm),
  "caustics": fill(Caustics),
  "halftone-gradient": fill(HalftoneGradient),
  "volumetric-rays": fill(VolumetricRays),
  "curl-flow": fill(CurlFlow),
  "refracted-glass": fill(RefractedGlass),
  "brushed-metal": fill(BrushedMetal),
  "moire-weave": fill(MoireWeave),
  "velvet-sheen": fill(VelvetSheen),
  "translucent-wax": fill(TranslucentWax),
  "diffraction-grating": fill(DiffractionGrating),
};
