import { Pipe, PipeTransform } from '@angular/core';
import { iconsHtml } from './emoji-icons';

/**
 * `<span [innerHTML]="'arena.players' | t | icons"></span>`: the text with its emoji drawn as our icons.
 * `| icons: true` for a text that already is HTML.
 */
@Pipe({ name: 'icons', standalone: true })
export class IconsPipe implements PipeTransform {
  transform(text: string | null | undefined, html = false): string {
    return iconsHtml(text, html);
  }
}
