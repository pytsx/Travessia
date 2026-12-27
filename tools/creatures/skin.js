import * as T from 'three'

// Original red fox. Elliptical sections along +Z or +Y in each bone's bind
// space. The optional sixth column blends into the neighbouring joint.
// All patches, including the pads, share one skin and one draw.
export function foxSkin({ root, skeleton, bones }, recipe) {
  const points = [], colors = [], ids = [], weights = [], triangles = [], pads = []
  const origin = new T.Vector3(), color = new T.Color()
  const rust = 0xce4d1a, copper = 0xee7125, light = 0xff9339, red = 0x9e331c
  const ivory = 0xffefce, cream = 0xf4c087, brown = 0x452528, black = 0x201f26
  function loft(bone, along, rows, paint, next = bone, sides = 14) {
    const first = points.length/3
    const j = skeleton.bones.indexOf(bone), k = skeleton.bones.indexOf(next)
    origin.setFromMatrixPosition(skeleton.boneInverses[j].clone().invert())
    for (const [i,[s, x, c, rx, r, w = 0]] of rows.entries()) {
      for (let a = 0; a < sides; a++) {
        const t = a*2*Math.PI/sides, h = Math.cos(t)
        points.push(origin.x + x + rx*Math.sin(t),
          origin.y + (along === 'z' ? c+r*h : s),
          origin.z + (along === 'z' ? s : c-r*h))
        color.setHex(typeof paint === 'function' ? paint(i,h,Math.sin(t)) : paint)
        colors.push(color.r, color.g, color.b)
        ids.push(j,k,0,0)
        weights.push(1-w,w,0,0)
        if (i) {
          const p = first + (i-1)*sides, u = p+a, v = p+(a+1)%sides
          triangles.push(u,u+sides,v, v,u+sides,v+sides)
        }
      }
    }
  }
  function oval(b, paint, x, y, z, rx, ry, rz, n = 10) {
    loft(b, 'z', Array.from({length: 9}, (_, i) => {
      const a = i*Math.PI/8
      return [z-rz*Math.cos(a), x, y, rx*Math.sin(a), ry*Math.sin(a)]
    }), paint, b, n)
  }
  const trunk = bones[recipe.body], neck = bones[recipe.neck], head = bones[recipe.head]
  loft(trunk,'z',[
    [-.503,0,-.02,0,0],[-.46,0,-.008,.113,.116],[-.365,0,-.01,.164,.164],
    [-.26,0,-.018,.154,.167],[-.15,0,-.018,.139,.15],[-.018,0,-.032,.14,.158],
    [.15,0,-.042,.172,.187],[.276,0,-.038,.183,.212],[.381,0,-.02,.151,.18,.15],
    [.46,0,.014,.092,.119,.45],[.496,0,.044,0,0,.65]
  ],(i,h)=>h < -.57 ? (i>5?ivory:cream) : h>.7 ? rust : copper,neck,18)
  loft(neck,'z',[
    [-.14,0,-.04,.037,.07],[-.057,0,-.02,.141,.153],[.031,0,.004,.177,.184],
    [.118,0,.046,.154,.17,.12],[.187,0,.094,.121,.127,.45],[.243,0,.117,.083,.094,.81],
    [.264,0,.154,0,0,1]
  ],(i,h)=>h<-.3?ivory:h<.01?light:copper,head,16)
  // Throat ruff and cheeks.
  loft(neck,'y',[
    [-.24,0,.058,0,0],[-.165,0,.093,.074,.042],[-.059,0,.122,.114,.046],
    [.063,0,.147,.107,.058,.35],[.12,0,.161,0,0,.7]
  ],ivory,head,12)
  loft(head,'z',[
    [-.133,0,.01,0,0],[-.08,0,.022,.119,.117],[.008,0,.019,.157,.145],
    [.086,0,.014,.137,.119],[.124,0,.001,.094,.088],[.175,0,-.02,.063,.055],
    [.245,0,-.041,.042,.032],[.26,0,-.046,0,0]
  ],(i,h)=>h<-.22?ivory:h<.12&&i>=3?cream:i>4?light:copper,head,18)
  oval(head,ivory,0,-.066,.154,.069,.036,.096)
  oval(head,black,0,-.059,.2,.058,.012,.057)
  oval(head,black,0,-.031,.251,.043,.032,.031)
  for (const d of [-1,1]) {
    loft(head,'y',[
      [.074,.082*d,-.017,.075,.06],[.148,.103*d,-.034,.069,.052],
      [.24,.125*d,-.054,.042,.03],[.318,.141*d,-.081,.002,.003]
    ],(i,h)=>h>0||i>1?brown:rust,head,9)
    loft(head,'y',[
      [.124,.095*d,.017,.035,.014],[.161,.103*d,.012,.048,.016],
      [.268,.131*d,-.039,.001,.002]
    ],cream,head,8)
    oval(head,ivory,.101*d,-.033,.029,.071,.056,.091)
    oval(head,brown,.093*d,.044,.1,.038,.033,.029)
    oval(head,black,.099*d,.044,.111,.026,.026,.025)
    oval(head,0xf7ad36,.106*d,.042,.125,.017,.019,.014)
    oval(head,black,.108*d,.044,.131,.011,.017,.012)
    oval(head,0xffffff,.113*d,.054,.139,.006,.006,.006,6)
    oval(head,cream,.096*d,.09,.079,.025,.01,.021)
  }
  const [tail, brush] = recipe.tail.map(id=>bones[id])
  loft(tail,'z',[
    [-.806,0,-.185,0,0,1],[-.717,0,-.231,.06,.068,1],[-.627,0,-.25,.096,.099,1],
    [-.6,0,-.248,.1,.105,1],[-.507,0,-.226,.117,.12,.93],
    [-.374,0,-.164,.115,.129,.54],[-.225,0,-.086,.096,.105,.04],
    [-.105,0,-.027,.072,.082],[.034,0,0,.064,.06],[.064,0,.023,0,0]
  ],(i,h)=>i<3?ivory:h<-.5?red:h>.6?light:rust,brush)
  for (const [slot, chain] of Object.entries(recipe.legs)) {
    const [upper, lower, ankle, paw] = chain.map(id=>bones[id])
    const front = slot.startsWith('hand')
    const u = -lower.position.y, v = -ankle.position.y
    // Tapered continuous skin over the elbow/stifle and the wrist/hock.
    loft(upper,'y',[
      [-u-.052,0,0,.003,.003,1],[-u-.032,0,0,.047,.049,.85],[-u,0,0,.056,.059,.55],
      [-u+.07,0,0,.066,front?.071:.092,.07],[-.095,0,.006,.077,front?.089:.119],
      [.009,0,0,.084,front?.109:.135],[.097,0,-.01,.057,.072,.0],[.132,0,-.014,0,0]
    ],(i,h)=>i<2?rust:h<-.6?light:copper,lower,12)
    loft(lower,'y',[
      [-v-.032,0,0,.003,.003,1],[-v-.02,0,0,.028,.031,.94],[-v,0,0,.034,.038,.48],
      [-v+.075,0,0,.032,.039],[-.142,0,0,.036,.044],
      [-.078,0,0,.045,.055],[-.02,0,0,.051,.055],[.015,0,0,.045,.049],[.042,0,0,0,0]
    ],i=>i<3?brown:i===3?red:rust,ankle,10)
    const { y, z } = paw.position
    loft(ankle,'y',[
      [y+.033,0,z,.032,.033,1],[y+.061,0,z*.76,.031,.034,.33],
      [-.029,0,z*.18,.026,.031],[.003,0,0,.033,.035],[.03,0,0,0,0]
    ],(i,h)=>i>2&&h>.4?brown:black,paw,10)
    const first = points.length/3
    loft(paw,'y',[[0,0,.008,.037,.059],[.012,0,.009,.046,.068],
      [.039,0,.005,.043,.061],[.064,0,-.008,.033,.036],[.081,0,-.01,0,0]],
    (i,h)=>i===0?black:h<-.5?0x57312a:brown,paw,12)
    for (const x of [-.025,0,.025]) oval(paw,black,x,.018,.057,.017,.016,.021,6)
    pads.push({ slot, first, end: points.length/3 })
  }
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute(points,3))
  geometry.setAttribute('color', new T.Float32BufferAttribute(colors,3))
  geometry.setAttribute('skinIndex', new T.Uint16BufferAttribute(ids,4))
  geometry.setAttribute('skinWeight', new T.Float32BufferAttribute(weights,4))
  geometry.setIndex(triangles)
  geometry.computeVertexNormals()
  const material = new T.MeshStandardMaterial({ vertexColors: true, roughness: .93, flatShading: true })
  const mesh = new T.SkinnedMesh(geometry,material)
  root.add(mesh)
  mesh.bind(skeleton, new T.Matrix4())
  mesh.castShadow = true
  mesh.frustumCulled = false
  return { mesh, pads, dispose() { mesh.removeFromParent(); geometry.dispose(); material.dispose() } }
}
