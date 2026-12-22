import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';

const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,
  ignoreDefaultArgs:['--enable-unsafe-swiftshader','--unsafely-disable-devtools-self-xss-warnings']});
const results=[];
try{
  for(const backend of ['WebGPU','WebGL2']){
    const page=await browser.newPage({viewport:{width:1100,height:800}}),errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
    const url=new URL('/breathing-room.html',process.env.NIGHT_DRIVE_URL||'http://127.0.0.1:5196/');
    url.searchParams.set('still','1');if(backend==='WebGL2')url.searchParams.set('webgl','');
    await page.goto(url.href);await page.waitForFunction(()=>window.breathingRoom,null,{timeout:120000});
    const result=await page.evaluate(async()=>{
      const app=window.breathingRoom,{renderer,scene,camera,uniforms}=app;
      // Use the exact module instance that authored the live materials. A
      // second, unoptimized TSL instance has different positionLocal nodes and
      // can silently omit the original positionNode's displacement in probes.
      const threeUrl=performance.getEntriesByType('resource').find(entry=>
        /\/three_webgpu\.js(?:\?|$)/.test(entry.name))?.name;
      if(!threeUrl)throw new Error('Unable to locate the live Three.js module');
      const THREE=await import(threeUrl);
      if(!uniforms.rolling)throw new Error('Missing independent couch rolling uniform');
      const defaultRolling=uniforms.rolling.value;
      const target=new THREE.RenderTarget(240,160,{type:THREE.UnsignedByteType});
      async function sample(time,amount,growth,detail=1,rolling=defaultRolling){
        app.setTime(time);uniforms.amount.value=amount;uniforms.growth.value=growth;uniforms.detail.value=detail;
        uniforms.rolling.value=rolling;
        // Shadow nodes update once per animation frame. Let the new uniforms
        // reach that pass before sampling a second render target in the frame.
        await new Promise(requestAnimationFrame);
        renderer.setRenderTarget(target);renderer.render(scene,camera);
        const pixels=await renderer.readRenderTargetPixelsAsync(target,0,0,240,160);
        renderer.setRenderTarget(null);return pixels;
      }
      const delta=(a,b)=>{let pixels=0,total=0;for(let i=0;i<a.length;i+=4){
        const d=Math.abs(a[i]-b[i])+Math.abs(a[i+1]-b[i+1])+Math.abs(a[i+2]-b[i+2]);
        total+=d;if(d>6)pixels++;}return{pixels,total};};
      // Geometry stays frozen for this comparison. Changes to the local edge
      // map prove that pigment is growing/morphing spatially, beyond a uniform
      // palette or brightness animation.
      const changedEdges=(a,b)=>{
        const luminance=(data,i)=>data[i]*.2126+data[i+1]*.7152+data[i+2]*.0722;
        let pixels=0;
        for(let y=1;y<159;y++)for(let x=1;x<239;x++){
          const i=(y*240+x)*4;
          const edge=data=>Math.abs(luminance(data,i)-luminance(data,i+4))+
            Math.abs(luminance(data,i)-luminance(data,i+240*4));
          if(Math.abs(edge(a)-edge(b))>8)pixels++;
        }
        return pixels;
      };
      const night=await sample(1,0,0,1,0),restored=await sample(6,0,0,1,defaultRolling);
      const alive=await sample(1,.75,.85),exhale=await sample(6,.75,.85);
      const justBreathing=await sample(1,.75,0),coarse=await sample(1,.75,.85,0);
      const breathingExhale=await sample(6,.75,0);
      const patternInhale=await sample(1,0,.85),patternExhale=await sample(6,0,.85);
      const phaseTimes=[0,3,6,9,12],growthPersistence=[];
      for(const time of phaseTimes){
        const pixels=await sample(time,0,.85);
        growthPersistence.push({time,...delta(night,pixels),changedEdges:changedEdges(night,pixels)});
      }
      const rollingPixelChanges=[];
      for(const time of [2,6]){
        const off=await sample(time,.75,0,1,0),on=await sample(time,.75,0,1,defaultRolling);
        rollingPixelChanges.push({time,...delta(off,on)});
      }

      // Reuse the production vertex graph on isolated QA meshes and output
      // actual world coordinates into a floating-point target. No pigment,
      // lights, bump normals or shadow change can pass this displacement check.
      const {vec4,positionWorld,positionGeometry,positionLocal,modelWorldMatrix,attribute}=THREE.TSL;
      const positionTarget=new THREE.RenderTarget(240,160,{type:THREE.HalfFloatType});
      const probeScene=new THREE.Scene(),originalCamera=camera.matrixWorld.toArray();
      const oldClear=new THREE.Color();renderer.getClearColor(oldClear);
      const oldAlpha=renderer.getClearAlpha();renderer.setClearColor(0,0);
      scene.updateMatrixWorld(true);
      const geometry={};
      for(const name of ['Back wall','Seat cushion 2']){
        const source=scene.getObjectByName(name);
        if(!source)throw new Error(`Missing geometry probe: ${name}`);
        const material=new THREE.MeshBasicNodeMaterial({toneMapped:false,side:THREE.DoubleSide});
        material.positionNode=source.material.positionNode;
        material.outputNode=vec4(positionWorld,1);
        const probe=new THREE.Mesh(source.geometry,material);
        probe.matrixAutoUpdate=false;probe.matrix.copy(source.matrixWorld);probeScene.add(probe);
        const positions=async time=>{
          app.setTime(time);uniforms.amount.value=.75;uniforms.growth.value=0;
          await new Promise(requestAnimationFrame);
          renderer.setRenderTarget(positionTarget);renderer.render(probeScene,camera);
          const raw=await renderer.readRenderTargetPixelsAsync(positionTarget,0,0,240,160);
          renderer.setRenderTarget(null);
          return Array.from(raw,v=>raw instanceof Uint16Array?THREE.DataUtils.fromHalfFloat(v):v);
        };
        const a=await positions(1),b=await positions(6),distances=[];
        let silhouettePixels=0,visiblePixels=0;
        for(let i=0;i<a.length;i+=4){
          const aa=a[i+3]>.5,bb=b[i+3]>.5;
          if(aa||bb)visiblePixels++;
          if(aa!==bb)silhouettePixels++;
          if(aa&&bb)distances.push(Math.hypot(a[i]-b[i],a[i+1]-b[i+1],a[i+2]-b[i+2]));
        }
        distances.sort((a,b)=>a-b);
        geometry[name]={visiblePixels,silhouettePixels,overlapPixels:distances.length,
          meanShiftMetres:distances.reduce((sum,d)=>sum+d,0)/Math.max(1,distances.length),
          p95ShiftMetres:distances[Math.floor(distances.length*.95)]||0,
          finite:a.every(Number.isFinite)&&b.every(Number.isFinite)};
        probeScene.remove(probe);material.dispose();
      }

      // Freeze the QA mesh in its rest shape and evaluate the actual production
      // positionNode as a vertex varying. Fixed rest coordinates identify the
      // same four interior patches through time; a shared scalar inflation
      // would give every patch the same normalized temporal profile.
      const cushion=scene.getObjectByName('Seat cushion 2');
      const patchMaterial=new THREE.MeshBasicNodeMaterial({toneMapped:false,side:THREE.DoubleSide});
      const restCoordinates=vec4(positionGeometry,1);
      const productionDelta=cushion.material.positionNode.sub(positionGeometry).toVarying('qaCushionDelta');
      const displacementOutput=vec4(productionDelta,1);
      patchMaterial.outputNode=restCoordinates;
      const patchProbe=new THREE.Mesh(cushion.geometry,patchMaterial);
      patchProbe.matrixAutoUpdate=false;patchProbe.matrix.copy(cushion.matrixWorld);probeScene.add(patchProbe);
      const center=new THREE.Vector3().setFromMatrixPosition(cushion.matrixWorld);
      const patchCamera=new THREE.OrthographicCamera(-.8,.8,.6,-.6,.01,10);
      patchCamera.position.copy(center).add(new THREE.Vector3(0,2,0));patchCamera.up.set(0,0,-1);patchCamera.lookAt(center);
      const readPatches=async()=>{
        renderer.setRenderTarget(positionTarget);renderer.render(probeScene,patchCamera);
        const raw=await renderer.readRenderTargetPixelsAsync(positionTarget,0,0,240,160);renderer.setRenderTarget(null);
        return Array.from(raw,v=>raw instanceof Uint16Array?THREE.DataUtils.fromHalfFloat(v):v);
      };
      const rest=await readPatches(),patchPixels=Array.from({length:4},()=>[]);
      for(let i=0;i<rest.length;i+=4){
        const [x,y,z,alpha]=rest.slice(i,i+4);
        if(alpha<.5||y<.10||Math.abs(x)>.5||Math.abs(z)>.38)continue;
        patchPixels[(x>0?1:0)+(z>0?2:0)].push(i);
      }
      patchMaterial.outputNode=displacementOutput;patchMaterial.needsUpdate=true;
      const profiles=Array.from({length:4},()=>[]);let patchFinite=true,patchMax=0;
      for(const time of phaseTimes){
        app.setTime(time);uniforms.amount.value=.75;uniforms.growth.value=0;
        await new Promise(requestAnimationFrame);
        const displacements=await readPatches();patchFinite&&=displacements.every(Number.isFinite);
        for(let p=0;p<patchPixels.length;p++){
          const indices=patchPixels[p];let sum=0;
          for(const i of indices){sum+=displacements[i+1];patchMax=Math.max(patchMax,Math.abs(displacements[i+1]));}
          profiles[p].push(sum/Math.max(1,indices.length));
        }
      }
      const correlation=(a,b)=>{
        const am=a.reduce((s,v)=>s+v,0)/a.length,bm=b.reduce((s,v)=>s+v,0)/b.length;
        let covariance=0,aa=0,bb=0;
        for(let i=0;i<a.length;i++){const av=a[i]-am,bv=b[i]-bm;covariance+=av*bv;aa+=av*av;bb+=bv*bv;}
        return covariance/Math.max(1e-12,Math.sqrt(aa*bb));
      };
      const correlations=[];
      for(let a=0;a<4;a++)for(let b=a+1;b<4;b++)correlations.push(correlation(profiles[a],profiles[b]));
      const localPatches={times:phaseTimes,pixelCounts:patchPixels.map(p=>p.length),verticalProfilesMetres:profiles,
        pairCorrelations:correlations,finite:patchFinite,maxAbsoluteDisplacementMetres:patchMax};
      probeScene.remove(patchProbe);patchMaterial.dispose();

      // A front-view probe measures ONLY the extra rolling contribution at the
      // same rest points, subtracting rolling=0 from the shipped default. The
      // production positionNode is evaluated on the GPU, without a CPU mirror,
      // pigment, changing camera or ray/intersection displacement standing in
      // for true outward volume.
      const rollingTimes=[0,2,4,6,8],rollingObjects=[],forwardSamples=[];
      let rollingFinite=true,rollingMaxAbsolute=0;
      for(const name of ['Seat cushion 2','Back cushion 2']){
        const source=scene.getObjectByName(name);
        if(!source)throw new Error(`Missing rolling probe: ${name}`);
        const bounds=source.geometry.boundingBox;
        if(!bounds)throw new Error(`Missing rolling bounds: ${name}`);
        const half=bounds.getSize(new THREE.Vector3()).multiplyScalar(.5);
        const material=new THREE.MeshBasicNodeMaterial({toneMapped:false,side:THREE.DoubleSide});
        material.outputNode=vec4(positionGeometry,1);
        const deltaNode=source.material.positionNode.sub(positionGeometry).toVarying(`qaRolling${rollingObjects.length}`);
        const worldDelta=modelWorldMatrix.mul(vec4(deltaNode,0)).xyz;
        const probe=new THREE.Mesh(source.geometry,material);
        probe.matrixAutoUpdate=false;probe.matrix.copy(source.matrixWorld);probeScene.add(probe);
        const center=bounds.getCenter(new THREE.Vector3()).applyMatrix4(source.matrixWorld);
        const frontCamera=new THREE.OrthographicCamera(-.82,.82,.6,-.6,.01,10);
        frontCamera.position.copy(center).add(new THREE.Vector3(0,0,2));frontCamera.lookAt(center);
        const read=async()=>{
          renderer.setRenderTarget(positionTarget);renderer.render(probeScene,frontCamera);
          const raw=await renderer.readRenderTargetPixelsAsync(positionTarget,0,0,240,160);renderer.setRenderTarget(null);
          return Array.from(raw,v=>raw instanceof Uint16Array?THREE.DataUtils.fromHalfFloat(v):v);
        };
        const rest=await read(),indices=[];
        for(let i=0;i<rest.length;i+=4){
          if(rest[i+3]>.5&&rest[i+2]>bounds.max.z-half.z*.2&&
            Math.abs(rest[i])<half.x*.72&&Math.abs(rest[i+1])<half.y*.72)indices.push(i);
        }
        material.outputNode=vec4(worldDelta,1);material.needsUpdate=true;
        const displacement=async(time,strength)=>{
          app.setTime(time);uniforms.amount.value=.75;uniforms.growth.value=0;uniforms.rolling.value=strength;
          await new Promise(requestAnimationFrame);return read();
        };
        const phases=[];
        for(const time of rollingTimes){
          const off=await displacement(time,0),on=await displacement(time,defaultRolling),forward=[];
          rollingFinite&&=off.every(Number.isFinite)&&on.every(Number.isFinite);
          for(const i of indices){
            const amount=on[i+2]-off[i+2];forward.push(amount);forwardSamples.push(amount);
            rollingMaxAbsolute=Math.max(rollingMaxAbsolute,Math.abs(amount));
          }
          forward.sort((a,b)=>a-b);
          phases.push({time,meanForwardMetres:forward.reduce((sum,v)=>sum+v,0)/Math.max(1,forward.length),
            p95ForwardMetres:forward[Math.floor(forward.length*.95)]||0,
            outwardFraction:forward.filter(v=>v>.01).length/Math.max(1,forward.length)});
        }
        rollingObjects.push({name,pixelCount:indices.length,phases});probeScene.remove(probe);material.dispose();
      }
      forwardSamples.sort((a,b)=>a-b);
      const rolling={defaultStrength:defaultRolling,pixelChanges:rollingPixelChanges,times:rollingTimes,finite:rollingFinite,
        aggregateP95ForwardMetres:forwardSamples[Math.floor(forwardSamples.length*.95)]||0,
        peakMeanForwardMetres:Math.max(...rollingObjects.flatMap(object=>object.phases.map(phase=>phase.meanForwardMetres))),
        maxAbsoluteForwardMetres:rollingMaxAbsolute,objects:rollingObjects};

      // Roomward wall motion is +Z on the back wall and -X on the right wall.
      // Measure the added rolling field at fixed rest points, as for cushions.
      const wallRollingObjects=[],wallForward=[];let wallFinite=true,wallMaxAbsolute=0;
      for(const descriptor of [{name:'Back wall',axis:2,sign:1},{name:'Right wall',axis:0,sign:-1}]){
        const {name,axis,sign}=descriptor,source=scene.getObjectByName(name);
        if(!source.geometry.boundingBox)source.geometry.computeBoundingBox();
        const bounds=source.geometry.boundingBox;
        const half=bounds.getSize(new THREE.Vector3()).multiplyScalar(.5);
        const material=new THREE.MeshBasicNodeMaterial({toneMapped:false,side:THREE.DoubleSide,color:source.material.color});
        material.outputNode=vec4(positionGeometry,1);
        const productionDelta=source.material.positionNode.sub(positionGeometry).toVarying(`qaWallRolling${axis}`);
        const wallDelta=modelWorldMatrix.mul(vec4(productionDelta,0)).xyz;
        const probe=new THREE.Mesh(source.geometry,material);probe.matrixAutoUpdate=false;probe.matrix.copy(source.matrixWorld);probeScene.add(probe);
        const center=bounds.getCenter(new THREE.Vector3()).applyMatrix4(source.matrixWorld);
        const horizontal=axis===2?half.x:half.z;
        const wallCamera=new THREE.OrthographicCamera(-horizontal*1.1,horizontal*1.1,half.y*1.1,-half.y*1.1,.01,12);
        const direction=new THREE.Vector3();direction.setComponent(axis,sign*4);
        wallCamera.position.copy(center).add(direction);wallCamera.lookAt(center);
        const read=async()=>{
          renderer.setRenderTarget(positionTarget);renderer.render(probeScene,wallCamera);
          const raw=await renderer.readRenderTargetPixelsAsync(positionTarget,0,0,240,160);renderer.setRenderTarget(null);
          return Array.from(raw,v=>raw instanceof Uint16Array?THREE.DataUtils.fromHalfFloat(v):v);
        };
        const rest=await read(),indices=[];
        for(let i=0;i<rest.length;i+=4){
          const facing=sign>0?rest[i+axis]>bounds.max.getComponent(axis)-half.getComponent(axis)*.2:
            rest[i+axis]<bounds.min.getComponent(axis)+half.getComponent(axis)*.2;
          const horizontalPosition=rest[i+(axis===2?0:2)];
          if(rest[i+3]>.5&&facing&&Math.abs(horizontalPosition)<horizontal*.72&&Math.abs(rest[i+1])<half.y*.72)indices.push(i);
        }
        material.outputNode=vec4(wallDelta,1);material.needsUpdate=true;
        const sampleWall=async(time,strength,growth=0)=>{
          app.setTime(time);uniforms.amount.value=.75;uniforms.growth.value=growth;uniforms.rolling.value=strength;
          await new Promise(requestAnimationFrame);return read();
        };
        const phases=[];
        for(const time of rollingTimes){
          const off=await sampleWall(time,0),on=await sampleWall(time,defaultRolling),forward=[];
          wallFinite&&=off.every(Number.isFinite)&&on.every(Number.isFinite);
          for(const i of indices){const shift=(on[i+axis]-off[i+axis])*sign;
            forward.push(shift);wallForward.push(shift);wallMaxAbsolute=Math.max(wallMaxAbsolute,Math.abs(shift));}
          forward.sort((a,b)=>a-b);
          phases.push({time,meanRoomwardMetres:forward.reduce((sum,v)=>sum+v,0)/Math.max(1,forward.length),
            p95RoomwardMetres:forward[Math.floor(forward.length*.95)]||0,
            roomwardFraction:forward.filter(v=>v>.01).length/Math.max(1,forward.length)});
        }
        // Freeze geometry and render the actual pigment graph: rolling may
        // deform its support, but must not replace or animate the fine material.
        material.outputNode=vec4(source.material.colorNode,1);material.needsUpdate=true;
        const pigmentOff=await sampleWall(2,0,.85),pigmentOn=await sampleWall(2,defaultRolling,.85);
        const pigmentDifference=pigmentOff.reduce((sum,v,i)=>sum+Math.abs(v-pigmentOn[i]),0);
        wallRollingObjects.push({name,pixelCount:indices.length,phases,pigmentDifference});probeScene.remove(probe);material.dispose();
      }
      wallForward.sort((a,b)=>a-b);
      const wallRolling={finite:wallFinite,aggregateP95RoomwardMetres:wallForward[Math.floor(wallForward.length*.95)]||0,
        peakMeanRoomwardMetres:Math.max(...wallRollingObjects.flatMap(object=>object.phases.map(phase=>phase.meanRoomwardMetres))),
        maxAbsoluteRoomwardMetres:wallMaxAbsolute,objects:wallRollingObjects};

      // Evaluate each production position graph at coincident WORLD anchors.
      // A separate raster attribute fills the tiny QA target while position
      // attributes retain the sampled world point. Subtract positionLocal so
      // the QA raster override cannot stand in for the source deformation.
      const anchorTarget=new THREE.RenderTarget(4,4,{type:THREE.HalfFloatType});
      const anchors=[{label:'wall corner',point:[3.83,3.14,-1.81],names:['Back wall','Right wall','Crown / back','Crown / right']},
        {label:'picture layers',point:[-.35,2.16,-1.75],names:['Back wall','Picture wooden frame','Picture mat','Seascape']}];
      const continuity=[];
      for(const anchor of anchors){
        const samples=[];
        for(const name of anchor.names){
          const source=scene.getObjectByName(name),local=new THREE.Vector3(...anchor.point).applyMatrix4(source.matrixWorld.clone().invert());
          const geometry=new THREE.BufferGeometry();
          geometry.setAttribute('position',new THREE.Float32BufferAttribute(Array.from({length:3},()=>local.toArray()).flat(),3));
          const normal=name==='Right wall'?[-1,0,0]:[0,0,1];
          geometry.setAttribute('normal',new THREE.Float32BufferAttribute([...normal,...normal,...normal],3));
          geometry.setAttribute('qaRaster',new THREE.Float32BufferAttribute([-1,-1,0,3,-1,0,-1,3,0],3));
          const material=new THREE.MeshBasicNodeMaterial({toneMapped:false,side:THREE.DoubleSide});
          const deltaNode=source.material.positionNode.sub(positionLocal).toVarying();
          material.positionNode=attribute('qaRaster','vec3');material.outputNode=vec4(modelWorldMatrix.mul(vec4(deltaNode,0)).xyz,1);
          const probe=new THREE.Mesh(geometry,material);probe.frustumCulled=false;probe.matrixAutoUpdate=false;probe.matrix.copy(source.matrixWorld);probeScene.add(probe);
          const center=new THREE.Vector3().setFromMatrixPosition(source.matrixWorld),anchorCamera=new THREE.OrthographicCamera(-1,1,1,-1,.01,10);
          anchorCamera.position.copy(center).add(new THREE.Vector3(0,0,2));anchorCamera.lookAt(center);
          const values=[];
          for(const time of [0,4,8])for(const strength of [0,defaultRolling]){
            app.setTime(time);uniforms.amount.value=.75;uniforms.rolling.value=strength;
            await new Promise(requestAnimationFrame);renderer.setRenderTarget(anchorTarget);renderer.render(probeScene,anchorCamera);
            const raw=await renderer.readRenderTargetPixelsAsync(anchorTarget,0,0,4,4);renderer.setRenderTarget(null);
            const data=Array.from(raw,v=>raw instanceof Uint16Array?THREE.DataUtils.fromHalfFloat(v):v);
            values.push({time,strength,displacement:data.slice(0,3),alpha:data[3],finite:data.every(Number.isFinite)});
          }
          samples.push({name,values});probeScene.remove(probe);material.dispose();geometry.dispose();
        }
        let maxDifference=0;
        for(const sample of samples.slice(1))for(let i=0;i<sample.values.length;i++){
          const a=samples[0].values[i].displacement,b=sample.values[i].displacement;
          maxDifference=Math.max(maxDifference,Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]));
        }
        continuity.push({label:anchor.label,maxDifferenceMetres:maxDifference,
          finite:samples.every(sample=>sample.values.every(value=>value.finite&&value.alpha>.5)),samples});
      }
      anchorTarget.dispose();
      renderer.setClearColor(oldClear,oldAlpha);positionTarget.dispose();
      const result={...app.diagnostics(),motion:delta(alive,exhale),enabled:delta(night,alive),
        restored:delta(night,restored),pigment:delta(justBreathing,alive),detailDifference:delta(coarse,alive),
        geometryOnlyMotion:delta(justBreathing,breathingExhale),patternOnlyMotion:delta(patternInhale,patternExhale),
        patternChangedEdges:changedEdges(patternInhale,patternExhale),growthPersistence,geometry,localPatches,rolling,wallRolling,continuity,
        cameraUnchanged:JSON.stringify(camera.matrixWorld.toArray())===JSON.stringify(originalCamera)};
      target.dispose();uniforms.detail.value=1;app.setTime(1);return result;
    });
    assert.equal(result.backend,backend);assert.equal(result.restored.total,0,'Off restores identical pixels at different times');
    assert.ok(result.rolling.defaultStrength>0,`${backend}: restored rolling must be visible by default`);
    assert.equal(result.rolling.finite,true,`${backend}: rolling position output remains finite`);
    assert.ok(result.rolling.objects.every(object=>object.pixelCount>100),`${backend}: rolling probes see meaningful front-face areas`);
    assert.ok(Math.max(...result.rolling.pixelChanges.map(phase=>phase.pixels))>500,`${backend}: rolling alone must visibly alter the room`);
    assert.ok(result.rolling.aggregateP95ForwardMetres>.04,
      `${backend}: aggregate outward rolling must exceed 4cm (actual ${result.rolling.aggregateP95ForwardMetres.toFixed(4)}m)`);
    assert.ok(result.rolling.peakMeanForwardMetres>.025,
      `${backend}: rolling must inflate a broad region, not a few vertices (actual mean ${result.rolling.peakMeanForwardMetres.toFixed(4)}m)`);
    assert.ok(result.rolling.maxAbsoluteForwardMetres<.3,`${backend}: rolling stays within a safe visible range`);
    console.log(JSON.stringify({backend,wallRolling:result.wallRolling,continuity:result.continuity.map(({label,maxDifferenceMetres,finite})=>({label,maxDifferenceMetres,finite}))}));
    assert.equal(result.wallRolling.finite,true,`${backend}: wall rolling stays finite`);
    assert.ok(result.wallRolling.aggregateP95RoomwardMetres>.025,
      `${backend}: broad wall rolling must exceed 2.5cm (actual ${result.wallRolling.aggregateP95RoomwardMetres.toFixed(4)}m)`);
    assert.ok(result.wallRolling.maxAbsoluteRoomwardMetres<.3,`${backend}: wall rolling stays bounded`);
    for(const wall of result.wallRolling.objects){
      assert.ok(wall.pixelCount>500,`${backend} ${wall.name}: probe sees a broad wall area`);
      assert.ok(Math.max(...wall.phases.map(phase=>phase.p95RoomwardMetres))>.025,`${backend} ${wall.name}: visible rolling reaches the wall`);
      assert.equal(wall.pigmentDifference,0,`${backend} ${wall.name}: rolling preserves the frozen fine pigment graph exactly`);
    }
    for(const anchor of result.continuity){
      assert.equal(anchor.finite,true,`${backend} ${anchor.label}: shared displacement probe is finite and visible`);
      assert.ok(anchor.maxDifferenceMetres<.002,
        `${backend} ${anchor.label}: adjoining material graphs must agree within 2mm (actual ${anchor.maxDifferenceMetres.toFixed(5)}m)`);
    }
    for(const key of ['motion','enabled','pigment','detailDifference'])assert.ok(result[key].pixels>200,`${backend} ${key} changes rendered pixels`);
    assert.ok(result.geometryOnlyMotion.pixels>500,`${backend}: geometry must move with pigment disabled`);
    assert.ok(result.patternOnlyMotion.pixels>500,`${backend}: pigment must grow with geometry frozen`);
    assert.ok(result.patternChangedEdges>100,`${backend}: local pattern edges must morph spatially`);
    for(const phase of result.growthPersistence){
      assert.ok(phase.pixels>1000,`${backend} t=${phase.time}: foliage must remain present throughout the cycle`);
      assert.ok(phase.changedEdges>200,`${backend} t=${phase.time}: persistent foliage must retain local structure`);
    }
    const patches=result.localPatches;
    assert.equal(patches.finite,true,`${backend}: local deformation stays finite`);
    assert.ok(patches.pixelCounts.every(count=>count>100),`${backend}: all four patches have sufficient GPU samples`);
    assert.ok(patches.verticalProfilesMetres.every(profile=>Math.max(...profile)-Math.min(...profile)>.01),
      `${backend}: every interior cushion patch must swell and relax`);
    assert.ok(Math.min(...patches.pairCorrelations)<.98,`${backend}: cushion patches must have distinct temporal profiles`);
    assert.ok(patches.maxAbsoluteDisplacementMetres<.5,`${backend}: cushion displacement stays bounded`);
    assert.equal(result.cameraUnchanged,true,'Breathing must not be simulated by moving the camera');
    for(const [name,probe] of Object.entries(result.geometry)){
      assert.equal(probe.finite,true,`${backend} ${name}: position readback remains finite`);
      assert.ok(probe.overlapPixels>100,`${backend} ${name}: probe sees a meaningful surface area`);
      assert.ok(probe.p95ShiftMetres>.025,`${backend} ${name}: visible surface must move by more than 2.5 cm`);
      assert.ok(probe.p95ShiftMetres<1,`${backend} ${name}: displacement stays bounded`);
    }
    for(const time of [1,6]){
      await page.evaluate(time=>window.breathingRoom.setTime(time),time);
      await page.waitForTimeout(50);
      await page.screenshot({path:`evidence/botanical-room-phase-${time}-${backend.toLowerCase()}.png`});
    }
    await page.evaluate(()=>window.breathingRoom.setTime(1));
    await page.getByRole('button',{name:'Resume',exact:true}).click();
    await page.waitForTimeout(250);const running=await page.evaluate(()=>window.breathingRoom.diagnostics());
    assert.equal(running.paused,false);assert.ok(running.time>1);
    await page.getByRole('button',{name:'Pause',exact:true}).click();
    const paused=await page.evaluate(()=>window.breathingRoom.diagnostics().time);
    await page.waitForTimeout(150);assert.equal(await page.evaluate(()=>window.breathingRoom.diagnostics().time),paused);
    const rollingInput=page.locator('#rolling'),initialRolling=await rollingInput.inputValue();
    await rollingInput.evaluate(input=>{input.value='0';input.dispatchEvent(new Event('input',{bubbles:true}));});
    assert.equal(await page.evaluate(()=>window.breathingRoom.uniforms.rolling.value),0,'Rolling control can remove the broad volume layer');
    await rollingInput.evaluate((input,value)=>{input.value=value;input.dispatchEvent(new Event('input',{bubbles:true}));},initialRolling);
    assert.equal(await page.evaluate(()=>window.breathingRoom.uniforms.rolling.value),Number(initialRolling));
    await page.getByRole('button',{name:'Original room',exact:true}).click();
    assert.deepEqual(await page.evaluate(()=>{const u=window.breathingRoom.uniforms;return[u.amount.value,u.growth.value,u.rolling.value];}),[0,0,0]);
    await page.getByRole('button',{name:'Original room',exact:true}).click();
    result.warmFrameIntervalsMs=await page.evaluate(async()=>{
      const intervals=[];let previous;
      for(let i=0;i<25;i++){
        const time=await new Promise(requestAnimationFrame);
        if(previous!==undefined)intervals.push(time-previous);previous=time;
      }
      intervals.sort((a,b)=>a-b);
      // Presented-frame cadence, including the live beauty/shadow loop. This
      // is a warm browser snapshot, not a GPU timer or a cross-device benchmark.
      return {mean:intervals.reduce((sum,v)=>sum+v,0)/intervals.length,
        p95:intervals[Math.floor(intervals.length*.95)],samples:intervals.length};
    });
    await page.screenshot({path:`evidence/botanical-room-${backend.toLowerCase()}.png`});
    assert.deepEqual(errors,[]);results.push({...result,errors});
    console.log(JSON.stringify({...results.at(-1),continuity:result.continuity.map(({label,maxDifferenceMetres,finite})=>({label,maxDifferenceMetres,finite}))}));
    await page.close();
  }
  const mobile=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,reducedMotion:'reduce'});
  await mobile.goto('http://127.0.0.1:5196/breathing-room.html');
  await mobile.waitForFunction(()=>window.breathingRoom,null,{timeout:120000});
  const reduced=await mobile.evaluate(()=>window.breathingRoom.diagnostics());
  assert.equal(reduced.paused,true);assert.equal(reduced.detail,0);assert.ok(reduced.pixelRatio<=1.5);
  await mobile.screenshot({path:'evidence/botanical-room-mobile.png'});results.push({mobile:reduced});await mobile.close();
}finally{
  await fs.writeFile('evidence/botanical-breathing-tests.json',JSON.stringify(results,null,2));await browser.close();
}
