export {pipeLow, pipeHigh, pipePitches, pipeName, stoppedBore, bores} from '../shared/reed-bores.mjs';
export const roundTripSamples = (rate, hertz) => rate / (2 * hertz) - 0.27;
