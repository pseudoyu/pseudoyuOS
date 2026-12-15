import type { Mesh, Object3D, PerspectiveCamera } from 'three'
import { Box3, Matrix4, Vector3 } from 'three'

/**
 * The corners of every part of a thing as it stands, each part in its own frame, so a leaning lamp counts as itself and
 * not as the box round it (the cord and the light are marked nobox). `squared`, for the camera: a part marked square
 * counts as it was built, the prints of the pile squared up wherever a frame has spread, turned or lifted them, so the
 * picture is the same before the first frame and after it and doesn't step back when the page is resized with a print
 * held up. Without it (the marks round a thing in focus) every part counts where it is
 */
export function eachCorner(root: Object3D, f: (c: Vector3) => void, squared = false) {
  const corner = new Vector3()
  const at = new Matrix4()
  root.updateWorldMatrix(true, true)
  root.traverseVisible((x) => {
    const m = x as Mesh
    if (!m.isMesh || m.userData.nobox)
      return
    if (!m.geometry.boundingBox)
      m.geometry.computeBoundingBox()
    at.identity()
    for (let p: Object3D | null = m; p && p !== root; p = p.parent) {
      if (!squared || !p.userData.square)
        at.premultiply(p.matrix)
    }
    at.premultiply(root.matrixWorld)
    const { min, max } = m.geometry.boundingBox!
    for (let i = 0; i < 8; i++) {
      f(corner.set(i & 1
        ? max.x
        : min.x, i & 2
        ? max.y
        : min.y, i & 4
        ? max.z
        : min.z).applyMatrix4(at))
    }
  })
}

/**
 * The camera above the front of the desk, looking down, as close as it can be with every point in the picture: a wide
 * band from low, a phone's tall one from higher. Sets the camera and returns where it looks. Pure geometry, so the tests
 * can take the same picture of the layout the desk does.
 */
export function fitCamera(camera: PerspectiveCamera, pts: Vector3[], aspect: number, target = new Vector3()) {
  const tall = aspect < 1.2
  const el = (tall ? 50 : 34) * Math.PI / 180
  camera.aspect = aspect
  camera.fov = tall ? 30 : 24
  const mid = new Box3().setFromPoints(pts).getCenter(new Vector3())
  target.set(mid.x, tall ? 6 : 10, mid.z)
  const dir = new Vector3(0, Math.sin(el), Math.cos(el))
  const v = new Vector3()
  const up = new Vector3()
  const right = new Vector3()
  const at = (d: number) => {
    camera.position.copy(target).addScaledVector(dir, d)
    camera.lookAt(target)
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
  }
  // as close as it can be, then the picture centred on what is in it, twice, since centring leaves room to come closer
  let d = 1200
  for (let pass = 0; pass < 3; pass++) {
    let lo = 20
    let hi = 1200
    for (let i = 0; i < 24; i++) {
      const m = (lo + hi) / 2
      at(m)
      const fits = pts.every((p) => {
        v.copy(p).project(camera)
        return Math.abs(v.x) < 0.95 && Math.abs(v.y) < 0.9
      })
      if (fits)
        hi = m
      else
        lo = m
    }
    d = hi
    at(d)
    let x0 = Infinity
    let x1 = -Infinity
    let y0 = Infinity
    let y1 = -Infinity
    for (const p of pts) {
      v.copy(p).project(camera)
      x0 = Math.min(x0, v.x)
      x1 = Math.max(x1, v.x)
      y0 = Math.min(y0, v.y)
      y1 = Math.max(y1, v.y)
    }
    const h = d * Math.tan(camera.fov * Math.PI / 360)
    up.set(0, 1, 0).applyQuaternion(camera.quaternion)
    right.set(1, 0, 0).applyQuaternion(camera.quaternion)
    target.addScaledVector(up, (y0 + y1) / 2 * h).addScaledVector(right, (x0 + x1) / 2 * h * camera.aspect)
  }
  at(d)
  return target
}
