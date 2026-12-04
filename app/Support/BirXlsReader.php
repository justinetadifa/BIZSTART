<?php
declare(strict_types=1);

namespace App\Support;

use RuntimeException;

/**
 * Pure-PHP OLE2 Compound Binary File (CFB) + BIFF8 (.xls) reader.
 * Reads worksheet names and sparse cell values (SST, LABEL, NUMBER, RK, MULRK, FORMULA)
 * directly from official Excel 97-2003 workbooks without external runtimes.
 */
final class BirXlsReader
{
    private const MAGIC = "\xD0\xCF\x11\xE0\xA1\xB1\x1A\xE1";
    private const END_OF_CHAIN = 0xFFFFFFFE;
    private const FREE_SECT = 0xFFFFFFFF;

    private string $workbookStream;
    /** @var array<int, string> */
    private array $sst = [];
    /** @var array<string, int> */
    private array $sheetOffsets = [];

    private function __construct(string $workbookStream)
    {
        $this->workbookStream = $workbookStream;
        $this->parseGlobals();
    }

    public static function fromBinary(string $binary): self
    {
        $workbook = self::extractWorkbookStream($binary);
        return new self($workbook);
    }

    /**
     * @return list<string>
     */
    public function sheetNames(): array
    {
        return array_keys($this->sheetOffsets);
    }

    /**
     * Returns sparse 1-based row map: [rowNumber => [colLetter => string|int|float]]
     *
     * @return array<int, array<string, string|int|float>>
     */
    public function readSheet(string $sheetName): array
    {
        if (!isset($this->sheetOffsets[$sheetName])) {
            throw new RuntimeException("Worksheet '{$sheetName}' was not found in the workbook.");
        }
        $pos = $this->sheetOffsets[$sheetName];
        $len = strlen($this->workbookStream);
        $rows = [];
        $depth = 0;
        $pendingFormulaCell = null;

        while ($pos + 4 <= $len) {
            $hdr = unpack('vtype/vsize', substr($this->workbookStream, $pos, 4));
            $type = $hdr['type'];
            $size = $hdr['size'];
            $pos += 4;
            if ($pos + $size > $len) {
                break;
            }
            $data = substr($this->workbookStream, $pos, $size);
            $pos += $size;

            if ($type === 0x0809) { // BOF
                $depth++;
                continue;
            }
            if ($type === 0x000A) { // EOF
                $depth--;
                if ($depth <= 0) {
                    break;
                }
                continue;
            }
            if ($depth !== 1) {
                continue;
            }

            if ($type === 0x0207 && $pendingFormulaCell !== null) { // STRING (cached formula string result)
                [$fRow, $fCol] = $pendingFormulaCell;
                $pendingFormulaCell = null;
                $text = self::readBiff8String16($data, 0);
                if ($text !== '') {
                    $rows[$fRow][$fCol] = $text;
                }
                continue;
            }
            $pendingFormulaCell = null;

            switch ($type) {
                case 0x00FD: // LABELSST
                    if ($size >= 10) {
                        $u = unpack('vrow/vcol/vxf/Vidx', $data);
                        $val = $this->sst[$u['idx']] ?? '';
                        if ($val !== '') {
                            $rows[$u['row'] + 1][self::colLetter($u['col'])] = $val;
                        }
                    }
                    break;

                case 0x0204: // LABEL
                    if ($size >= 8) {
                        $u = unpack('vrow/vcol/vxf', substr($data, 0, 6));
                        $val = self::readBiff8String16($data, 6);
                        if ($val !== '') {
                            $rows[$u['row'] + 1][self::colLetter($u['col'])] = $val;
                        }
                    }
                    break;

                case 0x0203: // NUMBER
                    if ($size >= 14) {
                        $u = unpack('vrow/vcol/vxf/enum', $data);
                        $rows[$u['row'] + 1][self::colLetter($u['col'])] = self::normalizeNumber($u['num']);
                    }
                    break;

                case 0x027E: // RK
                    if ($size >= 10) {
                        $u = unpack('vrow/vcol/vxf/Vrk', $data);
                        $rows[$u['row'] + 1][self::colLetter($u['col'])] = self::normalizeNumber(self::decodeRk($u['rk']));
                    }
                    break;

                case 0x00BD: // MULRK
                    if ($size >= 10) {
                        $u = unpack('vrow/vfirstCol', substr($data, 0, 4));
                        $lastCol = unpack('vlastCol', substr($data, $size - 2, 2))['lastCol'];
                        $rowNum = $u['row'] + 1;
                        $offset = 4;
                        for ($col = $u['firstCol']; $col <= $lastCol && $offset + 6 <= $size - 2; $col++) {
                            $rk = unpack('Vrk', substr($data, $offset + 2, 4))['rk'];
                            $rows[$rowNum][self::colLetter($col)] = self::normalizeNumber(self::decodeRk($rk));
                            $offset += 6;
                        }
                    }
                    break;

                case 0x0006: // FORMULA
                    if ($size >= 20) {
                        $u = unpack('vrow/vcol/vxf', substr($data, 0, 6));
                        $resultBytes = substr($data, 6, 8);
                        $marker = unpack('vhi', substr($resultBytes, 6, 2))['hi'];
                        $rowNum = $u['row'] + 1;
                        $colName = self::colLetter($u['col']);
                        if ($marker === 0xFFFF) {
                            $resultType = ord($resultBytes[0]);
                            if ($resultType === 0x00) {
                                $pendingFormulaCell = [$rowNum, $colName];
                            }
                        } else {
                            $num = unpack('e', $resultBytes)[1];
                            if (is_finite($num)) {
                                $rows[$rowNum][$colName] = self::normalizeNumber($num);
                            }
                        }
                    }
                    break;
            }
        }

        return $rows;
    }

    private function parseGlobals(): void
    {
        $pos = 0;
        $len = strlen($this->workbookStream);
        $depth = 0;

        while ($pos + 4 <= $len) {
            $hdr = unpack('vtype/vsize', substr($this->workbookStream, $pos, 4));
            $type = $hdr['type'];
            $size = $hdr['size'];
            $pos += 4;
            if ($pos + $size > $len) {
                break;
            }
            $data = substr($this->workbookStream, $pos, $size);
            $pos += $size;

            if ($type === 0x0809) {
                $depth++;
                continue;
            }
            if ($type === 0x000A) {
                $depth--;
                if ($depth <= 0) {
                    break;
                }
                continue;
            }

            if ($type === 0x0085 && $size >= 8) { // BOUNDSHEET
                $u = unpack('Voffset/Cstate/Ckind/CcharCount/Cflags', substr($data, 0, 8));
                $isUnicode = ($u['flags'] & 0x01) !== 0;
                $rawName = substr($data, 8, $isUnicode ? $u['charCount'] * 2 : $u['charCount']);
                $name = $isUnicode ? self::utf16ToUtf8($rawName) : self::latin1ToUtf8($rawName);
                $this->sheetOffsets[$name] = $u['offset'];
            } elseif ($type === 0x00FC) { // SST (+ adjacent CONTINUE records)
                $chunks = [$data];
                while ($pos + 4 <= $len) {
                    $next = unpack('vtype/vsize', substr($this->workbookStream, $pos, 4));
                    if ($next['type'] !== 0x003C) {
                        break;
                    }
                    $pos += 4;
                    $chunks[] = substr($this->workbookStream, $pos, $next['size']);
                    $pos += $next['size'];
                }
                $this->sst = self::parseSst($chunks);
            }
        }
    }

    /**
     * @param list<string> $chunks
     * @return array<int, string>
     */
    private static function parseSst(array $chunks): array
    {
        if ($chunks === [] || strlen($chunks[0]) < 8) {
            return [];
        }
        $uniqueCount = unpack('Vtotal/Vunique', substr($chunks[0], 0, 8))['unique'];
        $chunkIdx = 0;
        $offset = 8;
        $chunkCount = count($chunks);

        $readBytes = static function (int $n) use (&$chunks, &$chunkIdx, &$offset, $chunkCount): string {
            $out = '';
            while ($n > 0 && $chunkIdx < $chunkCount) {
                $avail = strlen($chunks[$chunkIdx]) - $offset;
                if ($avail <= 0) {
                    $chunkIdx++;
                    $offset = 0;
                    continue;
                }
                $take = min($n, $avail);
                $out .= substr($chunks[$chunkIdx], $offset, $take);
                $offset += $take;
                $n -= $take;
            }
            return $out;
        };

        $skipBytes = static function (int $n) use (&$chunks, &$chunkIdx, &$offset, $chunkCount): void {
            while ($n > 0 && $chunkIdx < $chunkCount) {
                $avail = strlen($chunks[$chunkIdx]) - $offset;
                if ($avail <= 0) {
                    $chunkIdx++;
                    $offset = 0;
                    continue;
                }
                $take = min($n, $avail);
                $offset += $take;
                $n -= $take;
            }
        };

        $strings = [];
        for ($i = 0; $i < $uniqueCount && $chunkIdx < $chunkCount; $i++) {
            while ($chunkIdx < $chunkCount && $offset >= strlen($chunks[$chunkIdx])) {
                $chunkIdx++;
                $offset = 0;
            }
            if ($chunkIdx >= $chunkCount) {
                break;
            }
            $header = $readBytes(3);
            if (strlen($header) < 3) {
                break;
            }
            $charCount = unpack('v', substr($header, 0, 2))[1];
            $flags = ord($header[2]);
            $isUnicode = ($flags & 0x01) !== 0;
            $hasExt = ($flags & 0x04) !== 0;
            $hasRich = ($flags & 0x08) !== 0;

            $richRuns = $hasRich ? unpack('v', $readBytes(2))[1] : 0;
            $extSize = $hasExt ? unpack('V', $readBytes(4))[1] : 0;

            $text = '';
            $remaining = $charCount;
            while ($remaining > 0 && $chunkIdx < $chunkCount) {
                if ($offset >= strlen($chunks[$chunkIdx])) {
                    $chunkIdx++;
                    $offset = 0;
                    if ($chunkIdx >= $chunkCount || strlen($chunks[$chunkIdx]) < 1) {
                        break;
                    }
                    // Each CONTINUE boundary inside an SST string begins with a 1-byte encoding flag.
                    $contFlag = ord($chunks[$chunkIdx][0]);
                    $offset = 1;
                    $isUnicode = ($contFlag & 0x01) !== 0;
                }
                $availBytes = strlen($chunks[$chunkIdx]) - $offset;
                $bytesPerChar = $isUnicode ? 2 : 1;
                $availChars = intdiv($availBytes, $bytesPerChar);
                if ($availChars <= 0) {
                    $chunkIdx++;
                    $offset = 0;
                    continue;
                }
                $takeChars = min($remaining, $availChars);
                $raw = substr($chunks[$chunkIdx], $offset, $takeChars * $bytesPerChar);
                $offset += $takeChars * $bytesPerChar;
                $remaining -= $takeChars;
                $text .= $isUnicode ? self::utf16ToUtf8($raw) : self::latin1ToUtf8($raw);
            }

            if ($richRuns > 0) {
                $skipBytes($richRuns * 4);
            }
            if ($extSize > 0) {
                $skipBytes($extSize);
            }
            $strings[$i] = $text;
        }

        return $strings;
    }

    private static function extractWorkbookStream(string $binary): string
    {
        if (strlen($binary) < 512 || substr($binary, 0, 8) !== self::MAGIC) {
            throw new RuntimeException('The downloaded workbook is not a valid Excel (.xls) binary file.');
        }

        $sectorShift = unpack('v', substr($binary, 30, 2))[1];
        $miniSectorShift = unpack('v', substr($binary, 32, 2))[1];
        $sectorSize = 1 << $sectorShift;
        $miniSectorSize = 1 << $miniSectorShift;
        if ($sectorSize !== 512 && $sectorSize !== 4096) {
            throw new RuntimeException('Unsupported Excel workbook sector size.');
        }

        $firstDirSector = unpack('V', substr($binary, 48, 4))[1];
        $miniCutoff = unpack('V', substr($binary, 56, 4))[1];
        $firstMiniFatSector = unpack('V', substr($binary, 60, 4))[1];
        $firstDifatSector = unpack('V', substr($binary, 68, 4))[1];
        $numDifatSectors = unpack('V', substr($binary, 72, 4))[1];

        $readSector = static function (int $sector) use ($binary, $sectorSize): string {
            $off = ($sector + 1) * $sectorSize;
            if ($off < 0 || $off >= strlen($binary)) {
                return '';
            }
            return substr($binary, $off, $sectorSize);
        };

        // 1. Collect FAT sector indices from header DIFAT (109 entries) + extra DIFAT chain.
        $fatSectors = [];
        $headerDifat = unpack('V109', substr($binary, 76, 436));
        foreach ($headerDifat as $sec) {
            if ($sec < 0xFFFFFFFC) {
                $fatSectors[] = $sec;
            }
        }
        $difatSec = $firstDifatSector;
        $difatCount = 0;
        $intsPerSector = intdiv($sectorSize, 4);
        while ($difatSec < 0xFFFFFFFC && $difatCount < $numDifatSectors && $difatCount < 1024) {
            $chunk = $readSector($difatSec);
            if (strlen($chunk) < $sectorSize) {
                break;
            }
            $entries = array_values(unpack("V{$intsPerSector}", $chunk));
            for ($i = 0; $i < $intsPerSector - 1; $i++) {
                if ($entries[$i] < 0xFFFFFFFC) {
                    $fatSectors[] = $entries[$i];
                }
            }
            $difatSec = $entries[$intsPerSector - 1];
            $difatCount++;
        }

        // 2. Build FAT table.
        $fat = [];
        foreach ($fatSectors as $sec) {
            $chunk = $readSector($sec);
            if ($chunk === '') {
                continue;
            }
            $count = intdiv(strlen($chunk), 4);
            foreach (unpack("V{$count}", $chunk) as $next) {
                $fat[] = $next;
            }
        }

        $readChain = static function (int $start, ?int $maxLen = null) use ($fat, $readSector, $sectorSize): string {
            $out = '';
            $sec = $start;
            $seen = 0;
            $limit = max(count($fat), 1);
            while ($sec !== self::END_OF_CHAIN && $sec !== self::FREE_SECT && $sec < 0xFFFFFFFC && $seen < $limit) {
                $out .= $readSector($sec);
                if ($maxLen !== null && strlen($out) >= $maxLen) {
                    return substr($out, 0, $maxLen);
                }
                $sec = $fat[$sec] ?? self::END_OF_CHAIN;
                $seen++;
            }
            return $maxLen !== null ? substr($out, 0, $maxLen) : $out;
        };

        // 3. Read directory stream and find Workbook/Book entry + Root Entry (for mini stream if ever needed).
        $dirStream = $readChain($firstDirSector);
        $entryCount = intdiv(strlen($dirStream), 128);
        $rootEntry = null;
        $workbookEntry = null;

        for ($i = 0; $i < $entryCount; $i++) {
            $entry = substr($dirStream, $i * 128, 128);
            $nameLen = unpack('v', substr($entry, 64, 2))[1];
            $objType = ord($entry[66]);
            if ($objType === 0 || $nameLen < 2 || $nameLen > 64) {
                continue;
            }
            $name = self::utf16ToUtf8(substr($entry, 0, $nameLen - 2));
            $startSec = unpack('V', substr($entry, 116, 4))[1];
            $size = unpack('V', substr($entry, 120, 4))[1];
            if ($objType === 5) {
                $rootEntry = ['start' => $startSec, 'size' => $size];
            } elseif ($objType === 2 && in_array(strtolower($name), ['workbook', 'book'], true)) {
                $workbookEntry = ['start' => $startSec, 'size' => $size];
            }
        }

        if ($workbookEntry === null) {
            throw new RuntimeException('Workbook stream was not found inside the Excel (.xls) file.');
        }

        if ($workbookEntry['size'] >= $miniCutoff || $rootEntry === null) {
            return $readChain($workbookEntry['start'], $workbookEntry['size']);
        }

        // Small workbook inside MiniStream.
        $miniFatRaw = $readChain($firstMiniFatSector);
        $miniFatCount = intdiv(strlen($miniFatRaw), 4);
        $miniFat = $miniFatCount > 0 ? array_values(unpack("V{$miniFatCount}", $miniFatRaw)) : [];
        $miniStream = $readChain($rootEntry['start'], $rootEntry['size']);

        $out = '';
        $sec = $workbookEntry['start'];
        $seen = 0;
        while ($sec < 0xFFFFFFFC && $seen <= count($miniFat)) {
            $out .= substr($miniStream, $sec * $miniSectorSize, $miniSectorSize);
            if (strlen($out) >= $workbookEntry['size']) {
                return substr($out, 0, $workbookEntry['size']);
            }
            $sec = $miniFat[$sec] ?? self::END_OF_CHAIN;
            $seen++;
        }
        return substr($out, 0, $workbookEntry['size']);
    }

    private static function decodeRk(int $rk): float
    {
        $div100 = ($rk & 0x01) !== 0;
        $isInt = ($rk & 0x02) !== 0;
        if ($isInt) {
            // Signed 30-bit integer (arithmetic shift right by 2)
            $signed = $rk & 0xFFFFFFFC;
            if ($signed >= 0x80000000) {
                $signed -= 0x100000000;
            }
            $value = (float) ($signed >> 2);
        } else {
            $bytes = "\x00\x00\x00\x00" . pack('V', $rk & 0xFFFFFFFC);
            $value = unpack('e', $bytes)[1];
        }
        return $div100 ? $value / 100.0 : $value;
    }

    private static function normalizeNumber(float $value): int|float
    {
        $rounded = round($value);
        if (abs($value - $rounded) < 1e-9 && abs($rounded) <= PHP_INT_MAX) {
            return (int) $rounded;
        }
        return $value;
    }

    private static function readBiff8String16(string $data, int $offset): string
    {
        if ($offset + 3 > strlen($data)) {
            return '';
        }
        $charCount = unpack('v', substr($data, $offset, 2))[1];
        $flags = ord($data[$offset + 2]);
        $isUnicode = ($flags & 0x01) !== 0;
        $pos = $offset + 3;
        if (($flags & 0x08) !== 0) {
            $pos += 2;
        }
        if (($flags & 0x04) !== 0) {
            $pos += 4;
        }
        $raw = substr($data, $pos, $isUnicode ? $charCount * 2 : $charCount);
        return $isUnicode ? self::utf16ToUtf8($raw) : self::latin1ToUtf8($raw);
    }

    private static function utf16ToUtf8(string $raw): string
    {
        return mb_convert_encoding($raw, 'UTF-8', 'UTF-16LE');
    }

    private static function latin1ToUtf8(string $raw): string
    {
        return mb_convert_encoding($raw, 'UTF-8', 'Windows-1252');
    }

    private static function colLetter(int $index): string
    {
        $letter = '';
        $n = $index + 1;
        while ($n > 0) {
            $rem = ($n - 1) % 26;
            $letter = chr(65 + $rem) . $letter;
            $n = intdiv($n - 1, 26);
        }
        return $letter;
    }
}
