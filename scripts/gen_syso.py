"""
Generates a valid x86_64 Windows COFF .syso resource object file embedding:
  - RT_ICON / RT_GROUP_ICON (ID 1) from build/appicon.ico
  - RT_MANIFEST (ID 1) enabling Common Controls v6 & Per-Monitor V2 DPI Awareness on Win 10/11
Zero external tools required; Go's linker automatically embeds *.syso during `go build`.
"""
import struct
import sys

MANIFEST_XML = b"""<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<assembly xmlns="urn:schemas-microsoft-com:asm.v1" manifestVersion="1.0">
  <assemblyIdentity version="1.1.0.0" processorArchitecture="amd64" name="Khang.GoiHocSinh" type="win32"/>
  <description>Goi Hoc Sinh - Classroom Random Picker</description>
  <dependency>
    <dependentAssembly>
      <assemblyIdentity type="win32" name="Microsoft.Windows.Common-Controls" version="6.0.0.0"
        processorArchitecture="*" publicKeyToken="6595b64144ccf1df" language="*"/>
    </dependentAssembly>
  </dependency>
  <application xmlns="urn:schemas-microsoft-com:asm.v3">
    <windowsSettings>
      <dpiAware xmlns="http://schemas.microsoft.com/SMI/2005/WindowsSettings">true/pm</dpiAware>
      <dpiAwareness xmlns="http://schemas.microsoft.com/SMI/2016/WindowsSettings">PerMonitorV2,PerMonitor</dpiAwareness>
    </windowsSettings>
  </application>
  <trustInfo xmlns="urn:schemas-microsoft-com:asm.v3">
    <security>
      <requestedPrivileges>
        <requestedExecutionLevel level="asInvoker" uiAccess="false"/>
      </requestedPrivileges>
    </security>
  </trustInfo>
</assembly>"""

def align8(b: bytes) -> bytes:
    rem = len(b) % 8
    return b if rem == 0 else b + b"\x00" * (8 - rem)

def build_syso(ico_path: str, out_path: str):
    with open(ico_path, "rb") as f:
        ico = f.read()

    reserved, ico_type, count = struct.unpack_from("<HHH", ico, 0)
    assert reserved == 0 and ico_type == 1 and count > 0

    grp_entries = []
    icon_blobs = []
    for i in range(count):
        w, h, color_cnt, rsv, planes, bit_cnt, size, offset = struct.unpack_from("<BBBBHHII", ico, 6 + i * 16)
        blob = ico[offset : offset + size]
        icon_id = i + 1
        icon_blobs.append((icon_id, blob))
        # GRPICONDIRENTRY (14 bytes: last field is uint16 resource ID instead of uint32 file offset)
        grp_entries.append(struct.pack("<BBBBHHIH", w, h, color_cnt, rsv, planes, bit_cnt, size, icon_id))

    grp_blob = struct.pack("<HHH", 0, 1, count) + b"".join(grp_entries)

    # Resource types (sorted ascending by Type ID as required by PE resource directory):
    #   3  = RT_ICON        (IDs 1..count)
    #   14 = RT_GROUP_ICON  (ID 1)
    #   24 = RT_MANIFEST    (ID 1)
    types = [
        (3, icon_blobs),
        (14, [(1, grp_blob)]),
        (24, [(1, MANIFEST_XML)]),
    ]

    # Calculate directory tree size
    # Root dir: 16 + len(types)*8
    dir_buf = bytearray()
    root_size = 16 + len(types) * 8
    dir_buf.extend(struct.pack("<IIHHHH", 0, 0, 0, 0, 0, len(types)))

    type_dirs_offset = root_size
    # Reserve root entries
    root_entries_pos = len(dir_buf)
    dir_buf.extend(b"\x00" * (len(types) * 8))

    lang_dirs = []
    for t_idx, (t_id, items) in enumerate(types):
        t_off = len(dir_buf)
        struct.pack_into("<II", dir_buf, root_entries_pos + t_idx * 8, t_id, 0x80000000 | t_off)
        dir_buf.extend(struct.pack("<IIHHHH", 0, 0, 0, 0, 0, len(items)))
        e_pos = len(dir_buf)
        dir_buf.extend(b"\x00" * (len(items) * 8))
        lang_dirs.append((e_pos, items))

    data_entry_positions = []
    for e_pos, items in lang_dirs:
        for i_idx, (res_id, blob) in enumerate(items):
            l_off = len(dir_buf)
            struct.pack_into("<II", dir_buf, e_pos + i_idx * 8, res_id, 0x80000000 | l_off)
            # Language directory (1 entry: lang 0x0409)
            dir_buf.extend(struct.pack("<IIHHHH", 0, 0, 0, 0, 0, 1))
            le_pos = len(dir_buf)
            dir_buf.extend(b"\x00" * 8)
            data_entry_positions.append((le_pos, blob))

    data_entries_pos = []
    for le_pos, blob in data_entry_positions:
        de_off = len(dir_buf)
        struct.pack_into("<II", dir_buf, le_pos, 0x0409, de_off)
        dir_buf.extend(b"\x00" * 16)  # IMAGE_RESOURCE_DATA_ENTRY (16 bytes)
        data_entries_pos.append((de_off, blob))

    dir_padded = bytearray(align8(bytes(dir_buf)))
    relocs = []
    raw_data = bytearray()

    for idx, (de_off, blob) in enumerate(data_entries_pos):
        rva_offset_in_section = len(dir_padded) + len(raw_data)
        struct.pack_into("<IIII", dir_padded, de_off, rva_offset_in_section, len(blob), 0, 0)
        raw_data.extend(align8(blob))
        # COFF relocation: VirtualAddress = de_off (first field of IMAGE_RESOURCE_DATA_ENTRY),
        # SymbolTableIndex = 0 (.rsrc section symbol), Type = IMAGE_REL_AMD64_ADDR32NB (3)
        relocs.append(struct.pack("<IIH", de_off, 0, 3))

    section_data = bytes(dir_padded) + bytes(raw_data)
    reloc_bytes = b"".join(relocs)

    # Build x86_64 COFF object (.syso)
    # IMAGE_FILE_HEADER (20 bytes) + 1 IMAGE_SECTION_HEADER (40 bytes) = 60 bytes
    sec_data_ptr = 60
    reloc_ptr = sec_data_ptr + len(section_data)
    symtab_ptr = reloc_ptr + len(reloc_bytes)

    # 1 symbol in symbol table for ".rsrc" (18 bytes) + empty 4-byte string table
    sym_entry = struct.pack("<8sIhHBB", b".rsrc\x00\x00\x00", 0, 1, 0, 3, 0)  # IMAGE_SYM_CLASS_STATIC = 3
    str_table = struct.pack("<I", 4)

    coff_header = struct.pack(
        "<HHIIIHH",
        0x8664,          # IMAGE_FILE_MACHINE_AMD64
        1,               # NumberOfSections
        0,               # TimeDateStamp
        symtab_ptr,      # PointerToSymbolTable
        1,               # NumberOfSymbols
        0,               # SizeOfOptionalHeader
        0,               # Characteristics
    )

    # IMAGE_SCN_CNT_INITIALIZED_DATA (0x40) | IMAGE_SCN_MEM_READ (0x40000000)
    sec_header = struct.pack(
        "<8sIIIIIIHHI",
        b".rsrc\x00\x00\x00",
        0,
        0,
        len(section_data),
        sec_data_ptr,
        reloc_ptr,
        0,
        len(relocs),
        0,
        0x40000040,
    )

    with open(out_path, "wb") as out:
        out.write(coff_header)
        out.write(sec_header)
        out.write(section_data)
        out.write(reloc_bytes)
        out.write(sym_entry)
        out.write(str_table)

if __name__ == "__main__":
    ico = sys.argv[1] if len(sys.argv) > 1 else "build/appicon.ico"
    dst = sys.argv[2] if len(sys.argv) > 2 else "rsrc_windows_amd64.syso"
    build_syso(ico, dst)
    print(f"Generated {dst}")
