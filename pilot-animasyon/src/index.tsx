import React from 'react';
import {Composition, registerRoot} from 'remotion';
import {BinaVideo, type Plan, planSuresi} from './bina-kit/BinaVideo';
import katalog from './bina-kit/katalog.json';
import duvarPlan from '../deneme-duvar/plan.json';
import yakinPlan from '../deneme-yakin/plan.json';
import paftaPlan from '../deneme-pafta/plan.json';
import katalog2 from './bina-kit/katalog2.json';
import {KanalBanner, KanalLogo} from './bina-kit/Marka';

const Kok: React.FC = () => (
	<>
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
