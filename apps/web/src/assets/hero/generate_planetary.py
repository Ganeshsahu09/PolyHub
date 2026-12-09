"""Generate the original PolyHub hero assembly. Geometry and GLB are CC0-1.0."""
from math import acos, cos, pi, radians, sin, tan
from pathlib import Path

import numpy as np
import trimesh
from manifold3d import CrossSection, Manifold

MODULE_MM = 1.55
SUN_TEETH = 24
PLANET_TEETH = 18
RING_TEETH = SUN_TEETH + 2 * PLANET_TEETH
PLANET_CENTER = MODULE_MM * (SUN_TEETH + PLANET_TEETH) / 2
PLANET_ANGLES = (0, 120, 240)
PRESSURE_ANGLE = radians(20)

# sRGB swatches, metallic factor and roughness
FINISHES = {
    "Brushed silver": ([196, 207, 220, 255], 0.91, 0.28),
    "Machined steel": ([156, 170, 189, 255], 0.86, 0.31),
    "Gunmetal": ([77, 92, 110, 255], 0.79, 0.34),
    "Hardened fasteners": ([44, 54, 66, 255], 0.7, 0.29),
    "Teal seal": ([39, 144, 134, 255], 0.4, 0.37),
}


def position(radius, angle):
    return radius * cos(angle), radius * sin(angle), 0


def disk(radius, height, z, sides=72):
    return Manifold.cylinder(height, radius, circular_segments=sides).translate((0, 0, z))


def lathe(profile, sides=84):
    return CrossSection([np.array(profile)]).revolve(sides)


def band(inner, outer, low, high, chamfer=0.25, sides=84):
    return lathe([
        (inner, low), (outer - chamfer, low), (outer, low + chamfer),
        (outer, high - chamfer), (outer - chamfer, high), (inner, high),
    ], sides)


def pattern(radius, count, shape, offset=0):
    return Manifold.compose([
        shape.translate(position(radius, 2 * pi * index / count + offset))
        for index in range(count)
    ])


def involute_profile(teeth, pitch, root, outer, clearance=0):
    base = pitch * cos(PRESSURE_ANGLE)
    pitch_involute = tan(PRESSURE_ANGLE) - PRESSURE_ANGLE
    pitch_half = pi / (2 * teeth) + clearance / pitch

    def half_angle(radius):
        alpha = acos(min(1, base / radius))
        return pitch_half + pitch_involute - (tan(alpha) - alpha)

    samples = np.unique([root, *np.linspace(max(root, base), outer, 5)])
    outline = []
    for index in range(teeth):
        center = 2 * pi * index / teeth
        outline.extend(position(radius, center - half_angle(radius))[:2] for radius in samples)
        outline.extend(position(radius, center + half_angle(radius))[:2] for radius in reversed(samples))
    return CrossSection([np.array(outline)])


def spur(teeth, z, thickness):
    pitch = MODULE_MM * teeth / 2
    profile = involute_profile(teeth, pitch, pitch - 1.18 * MODULE_MM, pitch + MODULE_MM, -0.055)
    return profile.extrude(thickness).translate((0, 0, z))


def hex_socket(head_radius, low, high):
    head = band(0, head_radius, low, high, sides=24)
    return head - disk(head_radius * 0.48, 0.75, high - 0.58, sides=6).rotate((0, 0, 30))


def generate(output):
    parts = {name: [] for name in FINISHES}

    def add(finish, solid):
        parts[finish].append(solid)

    # Outer flange, stepped housing, seal and the internal tooth ring.
    mount_holes = pattern(55.1, 10, disk(2.35, 19, -0.5, sides=18), pi / 10)
    add("Machined steel", band(47.6, 60.2, 0, 3.2, 0.66) - mount_holes)
    carrier_shell = lathe([
        (49.0, 2.9), (56.2, 2.9), (57.1, 3.8), (57.1, 5.4),
        (56.6, 5.75), (56.6, 9.5), (57.6, 10.3), (57.6, 11.8),
        (57.1, 12.35), (49.0, 12.35),
    ])
    add("Gunmetal", carrier_shell)
    add("Teal seal", band(56.42, 56.74, 6.65, 7.0, 0.06))
    add("Machined steel", band(56.35, 56.99, 8.8, 9.18, 0.05))

    ring_pitch = MODULE_MM * RING_TEETH / 2
    cut_profile = involute_profile(RING_TEETH, ring_pitch, ring_pitch - MODULE_MM,
                                   ring_pitch + 1.24 * MODULE_MM, 0.07)
    ring_cutter = cut_profile.extrude(9).translate((0, 0, 4))
    add("Machined steel", disk(50.8, 7.65, 4.75, sides=84) - ring_cutter)
    counterbores = pattern(54.85, 10, disk(2.74, 2.35, 13.03, sides=20), pi / 10)
    add("Brushed silver", band(49.1, 59.0, 11.9, 15.02, 0.58) - counterbores)
    add("Gunmetal", band(49.55, 50.0, 15.02, 15.10, 0.018))
    add("Machined steel", band(51.07, 51.24, 15.02, 15.10, 0.015))
    add("Hardened fasteners", pattern(54.85, 10, hex_socket(2.3, 13.1, 14.82), pi / 10))

    # The rear carrier supports three planet shafts and the central hub.
    carrier = disk(20.3, 5.4, 0.18)
    for angle in PLANET_ANGLES:
        lobe = (disk(12, 5.4, 0.18) + disk(12, 5.4, 0.18).translate((PLANET_CENTER, 0, 0))).hull()
        carrier += lobe.rotate((0, 0, angle))
    add("Gunmetal", carrier - disk(7.0, 7, -0.1))

    # Three planets with recessed bearing faces and hex-socket fasteners.
    planet_holes = pattern(9.2, 5, disk(1.13, 9, 6.4, sides=20))
    planet = spur(PLANET_TEETH, 5.25, 8.65) - disk(4.2, 10.0, 5.0) - planet_holes
    flange = band(3.75, 7.72, 13.64, 14.65, sides=40)
    washer = band(4.25, 5.77, 14.65, 14.82, 0.04, sides=40)
    cap = hex_socket(3.87, 13.79, 15.91)
    for angle in PLANET_ANGLES:
        center = position(PLANET_CENTER, radians(angle))
        add("Machined steel", planet.rotate((0, 0, angle)).translate(center))
        add("Brushed silver", flange.translate(center))
        add("Gunmetal", washer.translate(center))
        add("Hardened fasteners", cap.translate(center))

    # Sun gear, raised output collar and recessed twelve-point bore.
    sun_windows = pattern(12.3, 6, disk(1.65, 10, 6.1, sides=24), pi / 8)
    sun = spur(SUN_TEETH, 5.15, 9.7).rotate((0, 0, 180 / SUN_TEETH))
    add("Brushed silver", sun - disk(7.7, 13.5, 4.5) - sun_windows)
    spline = CrossSection([np.array([
        position(radius, 2 * pi * (index + offset) / 12)[:2]
        for index in range(12)
        for offset, radius in ((0.0, 5.8), (0.21, 5.8), (0.31, 6.45), (0.72, 6.45), (0.84, 5.8))
    ])]).extrude(15.0).translate((0, 0, 7.7))
    hub = lathe([
        (0, 12.1), (9.35, 12.1), (9.35, 16.16), (8.45, 16.83),
        (8.45, 20.7), (7.78, 21.38), (0, 21.38),
    ])
    add("Brushed silver", hub - spline)
    add("Gunmetal", disk(5.9, 0.3, 12.1))
    add("Teal seal", band(8.0, 8.56, 17.35, 17.69, 0.08))

    scene = trimesh.Scene()
    for finish, solids in parts.items():
        meshes = []
        for solid in solids:
            if solid.volume() <= 0:
                raise ValueError(f"Empty assembly component for {finish}")
            converted = solid.to_mesh()
            meshes.append(trimesh.Trimesh(
                vertices=converted.vert_properties[:, :3], faces=converted.tri_verts, process=False,
            ))
        merged = trimesh.util.concatenate(meshes)
        smooth = trimesh.graph.smooth_shade(merged, angle=radians(28), facet_minarea=1)
        # Convert engineering Z-up to glTF Y-up and use metres in the asset.
        smooth.apply_transform(trimesh.transformations.rotation_matrix(-pi / 2, [1, 0, 0]))
        smooth.apply_scale(0.001)
        color, metallic, roughness = FINISHES[finish]
        smooth.visual = trimesh.visual.TextureVisuals(material=trimesh.visual.material.PBRMaterial(
            name=finish, baseColorFactor=color, metallicFactor=metallic, roughnessFactor=roughness,
        ))
        scene.add_geometry(smooth, geom_name=finish, node_name=finish)
    output.write_bytes(trimesh.exchange.gltf.export_glb(scene, include_normals=True))
    print(f"{output.name}: {sum(len(mesh.faces) for mesh in scene.geometry.values()):,} triangles, "
          f"{output.stat().st_size:,} bytes, {len(scene.geometry)} meshes")


if __name__ == "__main__":
    generate(Path(__file__).with_name("planetary-gear-assembly.glb"))
