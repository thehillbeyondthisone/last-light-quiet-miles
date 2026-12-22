// r185's WebGL backend links render pipelines synchronously inside render(). The first
// stereo frame needs a new ArrayCamera variant of almost every material (camera matrices
// become per-eye arrays), and linking ~34 of those blocked one XR frame for ~10 s on
// ANGLE/D3D11. While enabled, new render pipelines link through KHR_parallel_shader_compile
// and are completed by poll() once the driver reports them done. Renderer already skips
// objects whose pipeline is not ready, so frames keep flowing and objects appear as their
// programs finish. Mirrors WebGLBackend.createRenderPipeline (three 0.185.1, pinned);
// polling here rather than via window.requestAnimationFrame keeps it working when a
// headset browser throttles window rAF during an immersive session.
export function createAsyncPipelineCompile(renderer){
  const backend=renderer.backend,gl=backend.gl,parallel=backend.isWebGLBackend?backend.parallel:null,pending=[],variants=[];
  let enabled=false,linked=0,completed=0,lastCompletedAt=0;
  if(parallel){
    const createRenderPipeline=backend.createRenderPipeline.bind(backend);
    backend.createRenderPipeline=(renderObject,promises)=>{
      if(!enabled||promises)return createRenderPipeline(renderObject,promises);
      const pipeline=renderObject.pipeline,fragmentShader=backend.get(pipeline.fragmentProgram).shaderGPU,vertexShader=backend.get(pipeline.vertexProgram).shaderGPU,programGPU=gl.createProgram();
      gl.attachShader(programGPU,fragmentShader);gl.attachShader(programGPU,vertexShader);gl.linkProgram(programGPU);
      backend.set(pipeline,{programGPU,fragmentShader,vertexShader});
      if(variants.length<256)variants.push({object:renderObject.object.name,type:renderObject.object.type,material:renderObject.material.name,
        camera:renderObject.camera.isArrayCamera?'stereo':renderObject.camera.isOrthographicCamera?'orthographic':'perspective',
        context:renderObject.context?.id,attachments:renderObject.context?.textures?.map(texture=>texture.name),
        atMs:performance.now()});
      pending.push({renderObject,pipeline,programGPU});linked++;
    };
  }
  function poll(){
    for(let i=pending.length-1;i>=0;i--){
      const p=pending[i];
      // Released before linking finished; three already deleted its backend data.
      if(backend.get(p.pipeline).programGPU!==p.programGPU){pending.splice(i,1);continue;}
      if(gl.getProgramParameter(p.programGPU,parallel.COMPLETION_STATUS_KHR)){pending.splice(i,1);backend._completeCompile(p.renderObject,p.pipeline);completed++;lastCompletedAt=performance.now();}
    }
  }
  return {
    supported:!!parallel,
    setEnabled(value){enabled=!!value&&!!parallel;},
    poll(){if(pending.length)poll();},
    get pending(){return pending.length;},
    diagnostics:()=>({supported:!!parallel,enabled,pending:pending.length,linked,completed,lastCompletedAt,variants:[...variants]})
  };
}
