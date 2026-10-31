// Bake the fixed sea timbre into its noise loop. The two convex one-pole
// stages stay bounded and avoid Vivaldi's nonfinite native 420 Hz biquad.
export function lowpassNoiseBuffer(buffer,cutoff){
  const alpha=1-Math.exp(-2*Math.PI*Math.min(cutoff,buffer.sampleRate*.45)/buffer.sampleRate);
  for(let channel=0;channel<buffer.numberOfChannels;channel++){
    const data=buffer.getChannelData(channel);let first=0,second=0;
    // Warm from the preceding loop before writing, preserving the periodic seam.
    for(let i=0;i<data.length;i++){first+=alpha*(data[i]-first);second+=alpha*(first-second);}
    for(let i=0;i<data.length;i++){first+=alpha*(data[i]-first);second+=alpha*(first-second);data[i]=second;}
  }
  return buffer;
}
