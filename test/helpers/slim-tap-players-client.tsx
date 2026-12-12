import React from "react";
import {hydrateRoot} from "react-dom/client";
import {PlayerFixture} from "./slim-tap-players";
function Ready(){React.useEffect(()=>{document.documentElement.dataset.hydrated='yes';},[]);return <PlayerFixture/>;}
hydrateRoot(document.getElementById('players')!,<Ready/>);
