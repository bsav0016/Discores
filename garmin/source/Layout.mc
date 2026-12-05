import Toybox.Graphics;
import Toybox.Lang;
import Toybox.WatchUi;

// Drawing helpers shared by the screens. The watches differ a lot (260 to 454 pixels, round and rectangular, colour and
// monochrome), so positions are fractions of the screen and fonts are picked by screen height.
module Layout {
    /** Small screens (the Instinct 2 line is 156 to 176 pixels) get smaller fonts. */
    function isSmall(dc as Dc) as Boolean {
        return dc.getHeight() < 200;
    }

    function numberFont(dc as Dc) as FontType {
        return Graphics.FONT_NUMBER_HOT;   // the Instinct caps it at a smaller size by itself, and a score must be readable at a glance
    }

    function labelFont(dc as Dc) as FontType {
        return isSmall(dc) ? Graphics.FONT_TINY : Graphics.FONT_SMALL;
    }

    function noteFont(dc as Dc) as FontType {
        return isSmall(dc) ? Graphics.FONT_XTINY : Graphics.FONT_TINY;
    }

    /** Text centred on a point. */
    function centered(dc as Dc, x as Numeric, y as Numeric, font as FontType, text as String) as Void {
        dc.drawText(x, y, font, text, Graphics.TEXT_JUSTIFY_CENTER | Graphics.TEXT_JUSTIFY_VCENTER);
    }

    /**
     * Where the title line goes. Usually the top centre; on the Instinct 2 and 2S the small round second display takes the
     * top right, so the title moves to the left of it.
     */
    function titlePoint(dc as Dc) as [Numeric, Numeric] {
        // Only the Instinct watches have this function; calling it anywhere else crashes the app, so ask first.
        if (WatchUi has :getSubscreen) {
            var sub = WatchUi.getSubscreen();
            if (sub != null) {
                return [(sub.x as Number) / 2, (sub.y as Number) + (sub.height as Number) / 2];
            }
        }
        return [dc.getWidth() / 2, dc.getHeight() * 0.13];
    }

    /**
     * A filled round button with a thick - or + drawn as lines (a font's hyphen is too small to hit or read at a glance),
     * used for the stroke buttons on touch watches.
     */
    function roundButton(dc as Dc, x as Numeric, y as Numeric, radius as Numeric, plus as Boolean) as Void {
        dc.setColor(Graphics.COLOR_DK_GRAY, Graphics.COLOR_TRANSPARENT);
        dc.fillCircle(x, y, radius);
        dc.setColor(Graphics.COLOR_WHITE, Graphics.COLOR_TRANSPARENT);
        var arm = (radius * 0.5).toNumber();
        var thickness = (radius * 0.2).toNumber();
        dc.setPenWidth(thickness < 3 ? 3 : thickness);
        dc.drawLine(x - arm, y, x + arm, y);
        if (plus) {
            dc.drawLine(x, y - arm, x, y + arm);
        }
        dc.setPenWidth(1);
    }

    function clear(dc as Dc) as Void {
        dc.setColor(Graphics.COLOR_WHITE, Graphics.COLOR_BLACK);
        dc.clear();
    }
}
