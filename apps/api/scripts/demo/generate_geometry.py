"""Original PolyHub demonstration models and unverified geometry estimates."""
import argparse
import hashlib
import json
import math
from pathlib import Path

import numpy as np
import trimesh
from manifold3d import CrossSection as Section, Manifold as Solid
from PIL import Image, ImageDraw, ImageFilter

COLORS = {
    "Accessories": (79, 210, 192), "Engineering": (119, 163, 250), "Home Decor": (244, 165, 116),
    "Education": (184, 149, 253), "Toys": (243, 125, 151), "Electronics": (139, 214, 130),
}
DENSITY = {"PLA": 1.24, "PETG": 1.27, "ABS": 1.04, "TPU": 1.21}


def box(x, y, z, at=(0, 0, 0)):
    return Solid.cube((x, y, z)).translate(at)


def cylinder(r, h, at=(0, 0, 0), top=None, sides=64):
    return Solid.cylinder(h, r, r if top is None else top, sides).translate(at)


def sphere(r, at, scale=(1, 1, 1)):
    return Solid.sphere(r, 24).scale(scale).translate(at)


def poly(points):
    return Section([np.asarray(points, dtype=np.float64)])


def side(points, width):
    return poly(points).extrude(width).rotate((90, 0, 90))


def rounded(w, d, h, r=5, at=(0, 0, 0)):
    outline = Section.square((w - 2*r, d - 2*r)).translate((r, r)).offset(r)
    return outline.extrude(h).translate(at)


def shell(w, d, h, wall=3, radius=5):
    return rounded(w, d, h, radius) - rounded(w-2*wall, d-2*wall, h, max(1, radius-wall), (wall, wall, wall))


def rod(a, b, r):
    a, b = np.asarray(a), np.asarray(b)
    vector = b - a
    length = np.linalg.norm(vector)
    tilt = math.degrees(math.acos(vector[2] / length))
    heading = math.degrees(math.atan2(vector[1], vector[0]))
    return cylinder(r, length, sides=24).rotate((0, tilt, heading)).translate(tuple(a))


def turned(profile, sides=64):
    return poly([(0, profile[0][1]), *profile, (0, profile[-1][1])]).revolve(sides)


def ripple(r, height, waves, taper=0):
    angles = np.linspace(0, math.tau, 108, endpoint=False)
    radii = r + np.cos(waves * angles) * 2.7
    section = poly(np.column_stack((radii * np.cos(angles), radii * np.sin(angles))))
    return section.extrude(height, n_divisions=26, twist_degrees=32, scale_top=(1+taper, 1+taper))


def cable_yoke():
    part = rounded(88, 24, 14, 5)
    for x in (16, 35, 54, 73):
        part -= cylinder(4.3, 16, (x, 12, -1)) + box(4.4, 15, 16, (x-2.2, -1, -1))
    return part


def stand():
    return side([(0,0),(69,0),(69,7),(54,7),(22,93),(15,93),(40,12),(8,12),(8,22),(0,22)], 75)


def headphones():
    base = rounded(110, 84, 8, 14)
    stem = cylinder(14, 126, (55, 42, 6), top=8).scale((1, 0.8, 1)).translate((0, 8.4, 0))
    cradle = sphere(24, (55, 42, 130), (1.45, .62, .44)) - sphere(22, (55, 42, 145), (1.35, .85, .51))
    return base + stem + cradle


def organizer():
    tray = shell(142, 92, 33, radius=11)
    return tray + box(3, 86, 29, (50, 3, 3)) + box(86, 3, 24, (53, 46, 3))


def laptop():
    base = rounded(115, 82, 8, 6)
    for y in (15, 49):
        shoulder = side([(0,0),(19,0),(16,32),(2,32)], 100).translate((7,y,6))
        base += shoulder
    return base


def gear(teeth):
    angles = []
    for tooth in range(teeth):
        for step, radius in [(0,26),(.20,26),(.32,31),(.63,31),(.78,26),(.92,26)]:
            angle = math.tau * (step + tooth) / teeth
            angles.append((radius * math.cos(angle), radius * math.sin(angle)))
    part = poly(angles).extrude(8) + cylinder(12, 12)
    part -= cylinder(4.1, 14, (0,0,-1))
    for angle in np.linspace(0, math.tau, 4, endpoint=False):
        part -= cylinder(3.7, 10, (17*math.cos(angle), 17*math.sin(angle),-1))
    return part


def bracket():
    part = box(88, 47, 7) + box(88, 7, 56, (0,0,5))
    for x in (5, 77):
        part += side([(0,0),(40,0),(0,44)], 6).translate((x,6,6))
    for x in (23, 65):
        part -= cylinder(3.3, 9, (x,28,-1))
        part -= cylinder(3.3, 9).rotate((90,0,0)).translate((x,8,34))
    return part


def flange():
    part = cylinder(39, 7) + cylinder(22, 19, (0,0,6), top=17)
    part -= cylinder(12, 27, (0,0,-1))
    for angle in np.linspace(0, math.tau, 6, endpoint=False):
        part -= cylinder(3.2, 9, (31*math.cos(angle),31*math.sin(angle),-1))
    return part


def bearing():
    part = rounded(104, 54, 10, 7) + cylinder(24, 21, (52,27,8))
    part -= cylinder(13, 34, (52,27,-1))
    for x in (13,91):
        part -= cylinder(3.4, 11, (x,27,-.5))
    return part


def duct():
    outer = cylinder(33, 15) + cylinder(33, 44, (0,0,14), top=19) + cylinder(19, 13, (0,0,57))
    inner = cylinder(29.7, 16, (0,0,-1)) + cylinder(29.7, 45, (0,0,14), top=15.7) + cylinder(15.7, 14, (0,0,57))
    return outer - inner


def vase():
    return ripple(41, 116, 8, .16) - ripple(36.7, 116, 8, .17).translate((0,0,4))


def planter():
    pot = cylinder(43, 68, top=52, sides=12) + cylinder(52, 6,(0,0,65), top=50, sides=12)
    pot -= cylinder(39, 68,(0,0,4), top=47, sides=12)
    for x,y in [(0,0), (19,0), (-19,0), (0,19), (0,-19)]:
        pot -= cylinder(2.6, 6, (x,y,-1))
    return pot


def tea_tray():
    tray = rounded(145, 76, 14, 13)
    for x in (33, 74, 112):
        tray -= cylinder(16.3, 13, (x,38,4), top=18.4)
    return tray


def lantern():
    part = cylinder(40, 68, sides=12) - cylinder(35, 68, (0,0,4), sides=12)
    for a in range(0,360,60):
        cut = side([(0,5),(12,5),(12,35),(6,47),(0,35)], 29).translate((22,-6,12)).rotate((0,0,a))
        part -= cut
    return part


def chain_kit():
    parts = Solid()
    for x,y in [(0,0), (31,0), (62,0), (15,27), (46,27), (77,27)]:
        link = cylinder(11, 5, (x,y,0)) - cylinder(7.5, 7, (x,y,-1))
        link -= box(3.4, 7, 7, (x-1.7,y+6,-1))
        parts += link
    head = sphere(15, (106,13,8), (1.15,.83,.63)) + cylinder(8, 5, (102,13,0))
    head += cylinder(9, 5,(89,13,0)) - cylinder(6,7,(89,13,-1))
    head = head - sphere(2.1,(111,21,13)) - sphere(2.1,(111,5,13))
    return parts + head


def racer():
    body = rounded(104, 47, 11, 7, (0,8,5))
    cabin = side([(13,0),(45,0),(37,13),(25,15)], 37).translate((32,8,14))
    for x in (22,81):
        for y in (8,56):
            body += cylinder(11, 9).rotate((90,0,0)).translate((x,y+3,11))
    return body + cabin + box(12, 46, 4,(89,9,18)) + box(3, 33, 7,(94,15,12))


def pawn():
    return turned([(18,0),(18,4),(15,7),(10,11),(7,24),(9,28),(8,32)]) + sphere(8.8,(0,0,38))


def rook():
    piece = turned([(18,0),(18,4),(14,8),(11,13),(11,34),(15,41),(15,54)])
    piece -= cylinder(10, 10,(0,0,46))
    for a in (0,90,180,270):
        piece -= box(6, 18, 8,(-3,5,48)).rotate((0,0,a))
    return piece


def knight():
    piece = turned([(18,0),(18,4),(14,9),(12,15)])
    profile = [(0,0),(26,0),(30,19),(37,27),(31,34),(22,30),(17,35),(15,44),(8,37),(4,27),(0,13)]
    head = side(profile, 14).translate((-7,-14,10))
    return piece + head - sphere(2, (6.8,15,42)) - sphere(2,(-6.8,15,42))


def case():
    part = shell(99, 69, 27, radius=8)
    for x,y in [(10,10),(89,10),(10,59),(89,59)]:
        part += cylinder(4, 9,(x,y,2))
        part -= cylinder(1.5, 7,(x,y,5))
    part -= box(18, 6, 8, (31,-1,8))
    for x in range(34,70,6):
        part -= box(2, 8, 12, (x,64,8))
    return part


def fan_grille():
    part = rounded(93,93,5,8) - cylinder(36, 7,(46.5,46.5,-1))
    for angle in range(0, 180, 45):
        part += box(76, 4, 4,(-38,-2,0)).rotate((0,0,angle)).translate((46.5,46.5,0))
    for x,y in [(8,8),(85,8),(8,85),(85,85)]:
        part -= cylinder(2.3,7,(x,y,-1))
    return part


def sensor_wall():
    part = shell(68, 54, 20, radius=7) + rounded(100, 23, 4, 5, (-16,31,0))
    for x in (-8,76):
        part -= cylinder(3.3,6,(x,43,-1))
    for x in (19,47):
        part -= cylinder(8,6).rotate((90,0,0)).translate((x,5,11))
    return part


def battery():
    part = shell(99, 77, 21, radius=8)
    for x in (18,39,60,81):
        part -= cylinder(9.5, 83).rotate((90,0,0)).translate((x,80,19))
    return part


def helix():
    base = cylinder(29, 5)
    def point(theta, sign, z):
        return (17*math.cos(theta)*sign, 17*math.sin(theta)*sign, z)
    for sign in (-1,1):
        last = point(0,sign,3)
        for step in range(1,65):
            curr = point(step*math.tau/22,sign,3+step*1.45)
            base += rod(last,curr,2.3) + sphere(2.3,curr)
            last = curr
    for step in range(2,65,4):
        z=3+step*1.45
        base += rod(point(step*math.tau/22,1,z), point(step*math.tau/22,-1,z), 1.6)
    return base


def terrain():
    terrain_block = rounded(110,97,5,7)
    for level in range(1,11):
        points = []
        for angle in np.linspace(0,math.tau,72,endpoint=False):
            radius = (44-level*3) * (1+.13*math.sin(3*angle)+.11*math.cos(5*angle))
            points.append((55+level*.44 + radius*math.cos(angle), 48+radius*math.sin(angle)*.82))
        terrain_block += poly(points).extrude(3.1).translate((0,0,2.7+2.8*level))
    return terrain_block


def molecule():
    part = cylinder(31, 5) + cylinder(5, 19)
    center = (0,0,29)
    part += sphere(9,center) + rod((0,0,12),center,4)
    for endpoint in ((-30,14,22), (30,14,22), (0,-29,49), (0,24,52)):
        part += rod(center,endpoint,3.0) + sphere(7,endpoint)
    return part


def angle_gauge():
    plate = poly([(0,0),(114,0),(0,83)]).extrude(6)
    cut = poly([(12,12),(75,12),(12,57)]).extrude(8).translate((0,0,-1))
    plate -= cut
    for x in range(20,101,8):
        plate -= box(1.2, 3 if x % 16 != 4 else 6, 1.5,(x,-.1,5))
    return plate


DESIGNS = [
    ("ridge-phone-stand","Ridge Angled Phone Stand","Accessories",stand,29,"Angled desk cradle with a front retaining lip and an open underside for charging."),
    ("arch-headphone-stand","Arch Headphone Stand","Accessories",headphones,48,"Sculpted headphone rest with a broad rounded base and a curved headband saddle."),
    ("divide-desk-organizer","Divide Desk Organizer","Accessories",organizer,42,"Three-compartment caddy for pens, cards and everyday desktop tools."),
    ("snap-cable-yoke","Snap Cable Yoke","Accessories",cable_yoke,15,"Four open cable guides for a desk edge. Check lead diameter before printing."),
    ("vertical-laptop-dock","Vertical Laptop Dock","Accessories",laptop,36,"Weighted-style platform with tapered rails. Confirm device thickness against the slot."),
    ("four-spoke-spur","Four-Spoke Spur Gear Study","Engineering",lambda: gear(24),31,"Vented spur-tooth geometry sample with a central bore. Verify fit before use."),
    ("twin-gusset-bracket","Twin-Gusset Mounting Bracket","Engineering",bracket,32,"Reinforced right-angle mount with pilot holes. Load rating requires physical testing."),
    ("six-bolt-flange","Six-Bolt Reducer Flange","Engineering",flange,37,"Concentric tapered adapter with a six-hole mounting circle."),
    ("bench-bearing-block","Bench Bearing Block","Engineering",bearing,32,"Compact circular mount for fit testing around a nominal 26 mm opening."),
    ("stepped-air-reducer","Stepped Air Duct Reducer","Engineering",duct,36,"Tapered air duct adapter with straight mating lips. Check tolerances before installation."),
    ("twist-vase","Monsoon Twist Vase","Home Decor",vase,69,"Open vase with a twisted eight-rib wall. Use a separate liner for water."),
    ("facet-planter","Facet Drainage Planter","Home Decor",planter,49,"Faceted planter with drainage openings and a reinforced lip."),
    ("ritual-tea-tray","Ritual Tea Tray","Home Decor",tea_tray,42,"Rounded tray with three round recesses for small accessories."),
    ("pierced-led-lantern","Pierced LED Lantern","Home Decor",lantern,53,"Patterned shade for a cool LED insert. Keep away from open flame."),
    ("clip-serpent-kit","Clip-Link Serpent Kit","Toys",chain_kit,45,"Separate flex-clip links and a sculpted head for assembling a jointed desk toy. Confirm clip fit with a test print."),
    ("pocket-rally-car","Pocket Rally Car","Toys",racer,45,"Miniature rally silhouette with integrated wheels and a raised rear wing."),
    ("spire-pawn","Spire Chess Pawn","Toys",pawn,16,"Original tournament-inspired pawn profile with a broad grip base."),
    ("rampart-rook","Rampart Chess Rook","Toys",rook,24,"Original crenellated rook with a recessed turret."),
    ("chamfer-knight","Chamfer Chess Knight","Toys",knight,34,"Original wedge-profile knight with inset eyes."),
    ("vented-controller-case","Vented Controller Enclosure","Electronics",case,54,"Vented project box base with four inner bosses and a side cutout. Verify board fit."),
    ("radial-fan-grille","Radial 92 mm Fan Grille","Electronics",fan_grille,28,"Radial grille prototype with corner mounting holes."),
    ("twin-sensor-panel","Twin Sensor Panel","Electronics",sensor_wall,34,"Wall panel with paired circular sensor openings and mounting ears."),
    ("cell-service-tray","Battery Service Tray","Electronics",battery,38,"Shallow organiser for cylindrical cells. Add insulation as required."),
    ("helix-ladder","Double Helix Teaching Model","Education",helix,47,"A freestanding classroom model showing two winding strands and connecting rungs."),
    ("contour-watershed","Contour Watershed Tile","Education",terrain,55,"Stacked contour relief for explaining elevation, slopes and ridgelines."),
    ("tetrahedral-molecule","Tetrahedral Bond Model","Education",molecule,44,"Classroom display of four bonds around a central atom."),
    ("bench-angle-gauge","Bench Angle Gauge","Education",angle_gauge,22,"Right-triangle prototype with engraved guide marks for geometry lessons."),
    ("puzzle-planet-pot","Orbit Ribbed Pencil Pot","Education",lambda: ripple(34,76,5)-ripple(29.6,76,5).translate((0,0,4)),39,"Twisted ribbed pen pot illustrating a changing cross-section and symmetry."),
]


def preview(mesh, color, file):
    size = 540
    vertices = mesh.vertices
    view = np.array([1.45,-2.1,1.38])
    view /= np.linalg.norm(view)
    right = np.cross([0,0,1], view)
    right /= np.linalg.norm(right)
    up = np.cross(view, right)
    points = vertices @ np.array([right, -up]).T
    center = (points.min(0) + points.max(0))/2
    projected = (points-center)*(382/max(np.ptp(points,axis=0))) + np.array([270,250])
    swatch = np.array(color)
    yy,xx = np.mgrid[:size,:size]
    glow = np.maximum(0, 1 - np.hypot(xx-264, yy-245)/390)
    background = np.empty((size,size,3),dtype=np.uint8)
    for channel,start in enumerate((10,14,23)):
        background[:,:,channel] = start + glow*(swatch[channel]*.08+17)
    image = Image.fromarray(background)
    shadow = Image.new("RGB", image.size)
    draw = ImageDraw.Draw(shadow)
    draw.ellipse((107,409,435,463), fill=(50,50,50))
    shadow = shadow.filter(ImageFilter.GaussianBlur(21)).convert("L")
    image.paste((4,7,13),(0,0,size,size),shadow)
    draw = ImageDraw.Draw(image)
    depth = (vertices @ view)[mesh.faces].mean(axis=1)
    light = np.array([-0.4,-0.5,.77])
    luminance = np.maximum(mesh.face_normals @ light, 0)
    visible = mesh.face_normals @ view > -0.02
    for index in np.argsort(depth):
        if visible[index]:
            shade = np.clip(swatch*(.40+.68*luminance[index])+10, 0,255)
            xy = [tuple(point) for point in projected[mesh.faces[index]]]
            draw.polygon(xy, fill=tuple(shade.astype(int)))
    image.save(file, optimize=True)


def estimate(solid, height):
    layer = .20
    count = math.ceil(height/layer)
    slices = [solid.slice(min((i+.5)*layer, height-1e-5)) for i in range(count)]
    printed = 0.
    overhangs = [Section()]
    for i, current in enumerate(slices):
        area = current.area()
        shell_area = area-current.offset(-.84).area()
        interior_skin = 0. if i < 4 or i + 4 >= count else (slices[i-4] ^ slices[i+4] ^ current).area()
        solid_area = min(area, shell_area + area-interior_skin)
        printed += (solid_area + (area-solid_area)*.20)*min(layer, height-i*layer)
        if i:
            overhangs.append(current - slices[i-1].offset(layer))
    support = 0.
    demand = Section()
    for i in range(count-1,-1,-1):
        support += (demand - slices[i]).area()*layer*.14
        demand += overhangs[i]
    return {
        "partMm3": round(printed,2), "supportMm3": round(support,2),
        "printSeconds": round(110 + (printed+support)/4.6*1.24 + count*1.45),
        "labourSeconds": round(360 + min(720, support*.020) + 0.9*count),
    }


def build(export):
    export.mkdir(exist_ok=True, parents=True)
    assets = []
    for slug,title,category,factory,royalty,description in DESIGNS:
        solid = factory()
        assert solid.volume() > 0, slug
        x0,y0,z0,x1,y1,z1 = solid.bounding_box()
        solid = solid.translate((-(x0+x1)/2, -(y0+y1)/2, -z0))
        converted = solid.to_mesh()
        original = trimesh.Trimesh(vertices=converted.vert_properties[:,:3], faces=converted.tri_verts, process=True)
        model_path = export / (slug+".stl")
        image_path = export / (slug+".png")
        original.export(model_path)
        mesh = trimesh.load_mesh(model_path)
        assert mesh.is_watertight and mesh.is_winding_consistent and mesh.volume > 0, slug
        assert np.allclose(mesh.extents, [x1-x0,y1-y0,z1-z0], atol=.002), slug
        preview(mesh,COLORS[category],image_path)
        calc = estimate(solid,z1-z0)
        assert 0 < calc["partMm3"] <= mesh.volume*1.02, (slug, calc, mesh.volume)
        assets.append({
            "slug":slug,"title":title,"category":category,"description":description,"royaltyPaise":royalty*100,
            "creator":"PolyHub procedural demonstration collection","source":"generate_geometry.py",
            "license":"CC0-1.0","attributionRequired":False,
            "geometry":{"boundingBoxX":float(mesh.extents[0]),"boundingBoxY":float(mesh.extents[1]),
                "boundingBoxZ":float(mesh.extents[2]),"volumeMm3":mesh.volume,"surfaceAreaMm2":mesh.area},
            "closedShells":len(mesh.split(only_watertight=True)), "estimate":calc,
            "files":{file.suffix[1:]:{"name":file.name,"sha256":hashlib.sha256(file.read_bytes()).hexdigest(),
                "bytes":file.stat().st_size} for file in (model_path,image_path)},
        })
        print(slug, mesh.extents.round(1), flush=True)
    manifest = {"license":"https://creativecommons.org/publicdomain/zero/1.0/","layerMicrons":200,
                "infillPercent":20,"densityGramsPerCm3":DENSITY,"models":assets}
    (export/"manifest.json").write_text(json.dumps(manifest, indent=2)+"\n", encoding="utf-8")


if __name__ == "__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("output",type=Path)
    build(parser.parse_args().output)
