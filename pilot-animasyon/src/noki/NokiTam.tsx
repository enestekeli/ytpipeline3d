/** 軒 kalibrasyonu — parçaların arka arkaya birleşimi. */
import React from 'react';
import {Series} from 'remotion';
import {NOKI_TOPLAM, Noki} from './Noki';
import {NOKI2_KARE, Noki2} from './Noki2';

export const NOKI_TAM_KARE = NOKI_TOPLAM + NOKI2_KARE;

export const NokiTam: React.FC = () => (
	<Series>
		<Series.Sequence durationInFrames={NOKI_TOPLAM}>
			<Noki />
		</Series.Sequence>
		<Series.Sequence durationInFrames={NOKI2_KARE}>
			<Noki2 />
		</Series.Sequence>
	</Series>
);
