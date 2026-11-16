import React from 'react';
import {Composition, registerRoot} from 'remotion';
import {FPS} from './ortak';
import {Pilot, toplamKare} from './Sahneler';
import {BuzDagiVideo} from './buzdagi/Video';
import {TOPLAM_KARE} from './buzdagi/zaman';
import {BINA_FPS, BINA_TOPLAM, BinaDeneme} from './bina/BinaDeneme';
import {NOKI_FPS, NOKI_TOPLAM, Noki} from './noki/Noki';
import {NOKI2_KARE, Noki2} from './noki/Noki2';
import {NokiTam, NOKI_TAM_KARE} from './noki/NokiTam';
import {BinaVideo, type Plan, planSuresi} from './bina-kit/BinaVideo';
import katalog from './bina-kit/katalog.json';
import duvarPlan from '../deneme-duvar/plan.json';
import yakinPlan from '../deneme-yakin/plan.json';
import paftaPlan from '../deneme-pafta/plan.json';
import katalog2 from './bina-kit/katalog2.json';
import {KanalBanner, KanalLogo} from './bina-kit/Marka';

const Kok: React.FC = () => (
	<>
		<Composition id="Pilot" component={Pilot} durationInFrames={toplamKare} fps={FPS} width={1920} height={1080} />
		<Composition id="BuzDagi" component={BuzDagiVideo} durationInFrames={TOPLAM_KARE} fps={FPS} width={1920} height={1080} />
		<Composition id="BuzDagiFoto" component={BuzDagiVideo} defaultProps={{fotolu: true}} durationInFrames={TOPLAM_KARE} fps={FPS} width={1920} height={1080} />
		<Composition id="BinaDeneme" component={BinaDeneme} durationInFrames={BINA_TOPLAM} fps={BINA_FPS} width={1920} height={1080} />
		<Composition id="Noki" component={Noki} durationInFrames={NOKI_TOPLAM} fps={NOKI_FPS} width={1920} height={1080} />
		<Composition id="Noki2" component={Noki2} durationInFrames={NOKI2_KARE} fps={30} width={1920} height={1080} />
		<Composition id="NokiTam" component={NokiTam} durationInFrames={NOKI_TAM_KARE} fps={30} width={1920} height={1080} />
		<Composition id="BinaKatalog" component={BinaVideo} defaultProps={{plan: katalog as Plan}} calculateMetadata={planSuresi} durationInFrames={300} fps={30} width={1920} height={1080} />
		<Composition id="DuvarDeneme" component={BinaVideo} defaultProps={{plan: duvarPlan as Plan}} calculateMetadata={planSuresi} durationInFrames={300} fps={30} width={1920} height={1080} />
		<Composition id="YakinDeneme" component={BinaVideo} defaultProps={{plan: yakinPlan as Plan}} calculateMetadata={planSuresi} durationInFrames={300} fps={30} width={1920} height={1080} />
		<Composition id="PaftaDeneme" component={BinaVideo} defaultProps={{plan: paftaPlan as Plan}} calculateMetadata={planSuresi} durationInFrames={300} fps={30} width={1920} height={1080} />
		<Composition id="BinaKatalog2" component={BinaVideo} defaultProps={{plan: katalog2 as Plan}} calculateMetadata={planSuresi} durationInFrames={300} fps={30} width={1920} height={1080} />
		{/* Kanal üretimi: plan dışarıdan --props ile gelir (araclar/plan-render.mjs). defaultProps yalnız Studio önizlemesi için. */}
		<Composition id="KanalLogo" component={KanalLogo} durationInFrames={1} fps={30} width={800} height={800} />
		<Composition id="KanalBanner" component={KanalBanner} durationInFrames={1} fps={30} width={2560} height={1440} />
		<Composition id="KanalVideo" component={BinaVideo} defaultProps={{plan: paftaPlan as Plan}} calculateMetadata={planSuresi} durationInFrames={300} fps={30} width={1920} height={1080} />
	</>
);

registerRoot(Kok);
