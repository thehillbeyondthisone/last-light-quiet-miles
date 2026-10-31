"""Export the authored East Port kit, grouped by material, without editing its scene."""
import bpy, json, math
from pathlib import Path
from mathutils import Vector

ROOT=Path(r'C:\Users\thisi\OneDrive\Documents\repos\threejs-conference-z31')
OUT=ROOT/'public'/'east-port'
OUT.mkdir(parents=True,exist_ok=True)
source=bpy.data.scenes['East Port - city kit preview']
original_scene=bpy.context.window.scene
bpy.context.window.scene=source
depsgraph=bpy.context.evaluated_depsgraph_get()
excluded=('EP_RoadSurface','EP_AlleySurface','EP_Puddle','EP_LaneDash','EP_Crosswalk','EP_BackgroundHaze')
objects=[];colliders=[];lights={};materials={};runtime_images={};simplify={}
for obj in source.objects:
    if obj.type not in {'MESH','CURVE','FONT'} or obj.name.startswith(excluded):continue
    evaluated=obj.evaluated_get(depsgraph)
    # Keep silhouette bevels; fine rails/shelves do not need 108 triangles per box.
    if obj.type=='MESH' and min(obj.dimensions)<.11:
        mesh=obj.data.copy()
    else:
        mesh=bpy.data.meshes.new_from_object(evaluated,preserve_all_data_layers=True,depsgraph=depsgraph)
    mesh.transform(obj.matrix_world)
    duplicate=bpy.data.objects.new('EP_Runtime_'+obj.name,mesh)
    objects.append(duplicate)
    if obj.type=='FONT':simplify[duplicate.name]=.18
    elif 'crate' in obj.name.lower():simplify[duplicate.name]=.12
    # Curve bounding boxes can include a one-metre bevel envelope even for a
    # millimetre-scale seam. Use the exported vertices, already in world space.
    points=[v.co for v in mesh.vertices]
    lo=[min(v[k] for v in points) for k in range(3)]
    hi=[max(v[k] for v in points) for k in range(3)]
    if lo[2]<2.2 and hi[2]>.35 and not any(c.name=='EP_signs' for c in obj.users_collection):
        colliders.append({'name':obj.name,'min':lo,'max':hi})
    for i,mat in enumerate(mesh.materials):
        if not mat:continue
        key=mat.get('polyhaven_id',mat.name)
        if key not in materials:
            copy=mat.copy();copy.name=mat.name+' / runtime'
            copy['cityRole']='window' if 'Window' in mat.name else 'facade' if key=='brick_wall_11' or mat.name in {'EP_WeatheredPlaster','EP_Concrete'} else 'surface'
            copy['echoFacade']=copy['cityRole'] in {'window','facade'}
            if copy.use_nodes:
                for node in copy.node_tree.nodes:
                    if node.type!='TEX_IMAGE' or not node.image:continue
                    original=node.image
                    if original.name not in runtime_images:
                        image=original.copy();image.name=original.name+' / runtime'
                        maximum=512 if 'crate' in key or 'barrel' in key else 1024
                        if max(image.size)>maximum:
                            ratio=maximum/max(image.size);image.scale(round(image.size[0]*ratio),round(image.size[1]*ratio))
                        runtime_images[original.name]=image
                    node.image=runtime_images[original.name]
            materials[key]=copy
        mesh.materials[i]=materials[key]
        bs=next((n for n in mat.node_tree.nodes if n.type=='BSDF_PRINCIPLED'),None) if mat.use_nodes else None
        if not bs or 'Window' in mat.name:continue
        emission=bs.inputs.get('Emission Color');strength=bs.inputs.get('Emission Strength')
        if not emission or not strength or strength.default_value<.3:continue
        center=[(lo[k]+hi[k])/2 for k in range(3)]
        if center[2]<.4 or center[2]>13:continue
        key=tuple(math.floor(v/4) for v in center)+(mat.name,)
        if key not in lights:lights[key]={'position':center,'color':list(emission.default_value[:3]),'power':.85,'name':mat.name}

runtime=bpy.data.scenes.new('East Port runtime export')
bpy.context.window.scene=runtime
for obj in objects:runtime.collection.objects.link(obj)
try:
    for obj in objects:
        if obj.name not in simplify:continue
        bpy.context.view_layer.objects.active=obj
        mod=obj.modifiers.new('Runtime silhouette reduction','DECIMATE');mod.ratio=simplify[obj.name]
        bpy.ops.object.modifier_apply(modifier=mod.name)
    for obj in runtime.objects:obj.select_set(True)
    bpy.context.view_layer.objects.active=objects[0]
    bpy.ops.object.join()
    joined=bpy.context.object;joined.name='East Port / material batches'
    export_op=bpy.ops.export_scene.gltf
    export_op(filepath=str(OUT/'city-kit.glb'),export_format='GLB',use_selection=True,use_active_scene=True,
              export_cameras=False,export_lights=False,export_extras=True,
              export_yup=True,export_apply=False,export_animations=False,
              export_image_format='JPEG',export_jpeg_quality=85,export_image_quality=85)
    mesh=joined.data;mesh.calc_loop_triangles()
    summary={'sourceObjects':len(objects),'materialBatches':len(mesh.materials),'triangles':len(mesh.loop_triangles),'colliders':len(colliders)}
    (OUT/'kit-metadata.json').write_text(json.dumps({'coordinates':'Blender metres, X/Y ground, Z up; GLB uses X/Z ground, Y up','colliders':colliders,'neonSources':list(lights.values()),'summary':summary},indent=2),encoding='utf-8')
    for suffix,filename in [('Diffuse','asphalt-albedo.jpg'),('Rough','asphalt-roughness.jpg'),('nor_gl','asphalt-normal.jpg')]:
        image=bpy.data.images['asphalt_03_'+suffix]
        if not image.packed_file:raise RuntimeError('Expected packed Poly Haven texture '+image.name)
        (OUT/filename).write_bytes(image.packed_file.data)
    manifest=json.loads((ROOT/'authoring'/'east-port-city-kit'/'asset-manifest.json').read_text(encoding='utf-8'))
    manifest['status']='Runtime material-batched GLB and CC0 road maps exported from the original Blender preview.'
    manifest.pop('next_runtime_step',None)
    manifest['runtimeExport']=summary
    manifest['runtimeTextureMaxSize']={'architecture':1024,'props':512,'asphalt':2048}
    (OUT/'asset-manifest.json').write_text(json.dumps(manifest,indent=2),encoding='utf-8')
    print('EXPORTED',json.dumps(summary), 'bytes',(OUT/'city-kit.glb').stat().st_size)
finally:
    bpy.context.window.scene=original_scene
    for obj in list(runtime.objects):bpy.data.objects.remove(obj,do_unlink=True)
    bpy.data.scenes.remove(runtime)
