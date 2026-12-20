import {
  Component,
  EventEmitter,
  HostListener,
  Injector,
  Input,
  OnInit,
  Output,
} from '@angular/core';
import { finalize } from 'rxjs/operators';
import { AppComponentBase } from '@shared/common/app-component-base';
import {
  CreateMarketplaceAccountServiceProxy,
  GetAccountForViewDto,
} from '@shared/service-proxies/service-proxies';

/** Payload emitted when the user picks an available connection. */
export interface CreateRelationEvent {
  account: GetAccountForViewDto;
  relation: any;
  /** Call when the parent finished (success or failure) to unlock the buttons. */
  done: () => void;
}

/** Payload emitted when the user removes an existing relation. */
export interface RemoveRelationEvent {
  account: GetAccountForViewDto;
  relation: any;
}

/**
 * Single place for everything related to an account's relations:
 *  - existing connections (chips, +N, visibility icon, "more" dialog)
 *  - available connections (primary button / dots menu)
 *
 * Used by the card view, the list view and the table view.
 */
@Component({
  selector: 'app-account-relations',
  templateUrl: './account-relations.component.html',
  styleUrls: ['./account-relations.component.scss'],
})
export class AccountRelationsComponent extends AppComponentBase implements OnInit {
  @Input() account: GetAccountForViewDto;
  @Input() fromMarketplace: boolean;
  @Input() loginTenaneSsin: string;

  /** Stretch the primary "available connection" button to the full width (cards view). */
  @Input() fullWidth = false;

  /** Horizontal alignment of the content. */
  @Input() align: 'start' | 'center' | 'between' | 'end' = 'start';

  @Output() createRelation = new EventEmitter<CreateRelationEvent>();
  @Output() removeRelation = new EventEmitter<RemoveRelationEvent>();

  isAuthenticated = false;
  isArabic = false;
  isSmallScreen = false;
  isCreatingRelation = false;
  showDialog = false;

  // Stable reference so ngFor / change detection never sees a "new" array.
  private readonly EMPTY: any[] = [];

  private readonly ICONS: Record<string, string> = {
    FOLLOW: 'assets/accounts/FOLLOW.png',
    CONNECT: 'assets/accounts/CONNECT.png',
    EMPLOY: 'assets/accounts/CONNECT.png',
    EMPLOYEE: 'assets/accounts/EMPLOYEE.png',
    JOIN: 'assets/accounts/JOIN.png',
  };

  constructor(
    injector: Injector,
    private _createMarketplaceAccountService: CreateMarketplaceAccountServiceProxy
  ) {
    super(injector);
  }

  ngOnInit(): void {
    const lang = abp.utils.getCookieValue('Abp.Localization.CultureName');
    this.isArabic = lang === 'ar' || lang === 'ar-EG';
    this.isAuthenticated = !!this.appSession?.user;
    this.checkScreenSize();
  }

  @HostListener('window:resize')
  checkScreenSize(): void {
    this.isSmallScreen = window.innerWidth <= 1023;
  }

  get connections(): any[] {
    return this.account?.connectionsInfo || this.EMPTY;
  }

  get available(): any[] {
    return this.account?.availableConnections || this.EMPTY;
  }

  // ------------------------------------------------------------------
  // actions
  // ------------------------------------------------------------------
  create(option: any): void {
    if (this.isCreatingRelation) {
      return;
    }

    this.isCreatingRelation = true;

    this.createRelation.emit({
      account: this.account,
      relation: option,
      done: () => (this.isCreatingRelation = false),
    });
  }

  remove(relation: any): void {
    this.removeRelation.emit({ account: this.account, relation });
  }

  openDialog(): void {
    this.showDialog = true;
  }

  toggleVisibility(relation: any): void {
    const ssin = this.account?.account?.ssin;
    if (!ssin || !relation) {
      return;
    }

    const makePublic = relation.visibility !== 'Public';

    this.showMainSpinner();

    this._createMarketplaceAccountService
      .createOrEditMarketplaceContactRelationship(
        this.loginTenaneSsin,
        ssin,
        false,
        makePublic,
        null,
        relation?.relationEntityId
      )
      .pipe(finalize(() => this.hideMainSpinner()))
      .subscribe(() => {
        relation.visibility = makePublic ? 'Public' : 'Private';

        makePublic
          ? this.notify.success(this.l('Account is Shared'))
          : this.notify.success(this.l('Account is Private'));
      });
  }

  // ------------------------------------------------------------------
  // helpers
  // ------------------------------------------------------------------
  formatName(label: string): string {
    if (!label) {
      return '';
    }

    if (label.startsWith('MPAction')) {
      const clean = label.replace('MPAction', '');
      return clean.charAt(0).toUpperCase() + clean.slice(1).toLowerCase();
    }

    return label;
  }

  getConnectionIcon(label?: string): string {
    const t = (label || '').toUpperCase();

    for (const key of Object.keys(this.ICONS)) {
      if (t.includes(key)) {
        return this.ICONS[key];
      }
    }

    return 'assets/accounts/CONNECT.png';
  }

  visibilityIcon(relation: any): string {
    return relation?.visibility === 'Public'
      ? '../../assets/accounts/views.png'
      : '../../assets/accounts/hidden.png';
  }
}