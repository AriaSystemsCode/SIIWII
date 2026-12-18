import { of } from 'rxjs';
import { TransactionType } from '@shared/service-proxies/service-proxies';
import { ShareTransactionTabComponent } from './share-transaction-tab.component';

describe('ShareTransactionTabComponent recipients', () => {
  let component: any;

  beforeEach(() => {
    component = Object.create(ShareTransactionTabComponent.prototype);
    component.checkSaveAvilabilty = jasmine.createSpy('checkSaveAvilabilty');
  });

  it('adds missing transaction contacts while preserving existing recipients', () => {
    const buyer = { id: 10, userId: 100 };
    const seller = { id: 20, userId: 200, contactRole: 'Seller' };
    const other = { id: 30, userId: 300, contactRole: 'Creator' };
    component.appTransactionsForViewDto = { transactionType: TransactionType.PurchaseOrder };
    component.sharedWithUsers = [buyer];
    component._AppTransactionServiceProxy = {
      getTransactionContacts: () => of([buyer, other, seller, seller])
    };

    component.ngOnInit();

    expect(component.sharingListForSave).toEqual([buyer, seller]);
    expect(component.editMode).toBeTrue();
  });

  it('adds the buyer for a sales order', () => {
    const buyer = { userId: 100, contactRole: 'Buyer' };
    const seller = { userId: 200, contactRole: 'Seller' };
    component.appTransactionsForViewDto = { transactionType: TransactionType.SalesOrder };
    component._AppTransactionServiceProxy = { getTransactionContacts: () => of([seller, buyer]) };

    component.ngOnInit();

    expect(component.sharingListForSave).toEqual([buyer]);
  });

  it('warns when a purchase order has no resolved seller', () => {
    component.appTransactionsForViewDto = { transactionType: TransactionType.PurchaseOrder };
    component._AppTransactionServiceProxy = {
      getTransactionContacts: () => of([{ userId: 100, contactRole: 'Buyer' }])
    };

    component.ngOnInit();

    expect(component.sharingListForSave).toEqual([]);
    expect(component.recipientResolutionError).toContain('seller');
  });

  it('filters duplicate selected users without dropping new recipients', () => {
    component.sharingList = [{ userId: 100 }];
    component.searchContact = [{ userId: 100 }, { userId: 200 }, { userId: 200 }];

    expect(component.validateSelectedContact()).toBeTrue();
    expect(component.searchContact).toEqual([{ userId: 200 }]);
  });

  it('uses the selected recipient identity in the share request', () => {
    component.orderId = 1;
    component.sharingListForSave = [{ userId: 200, tenantId: 2, contactSSIN: 'person', companySSIN: 'company' }];
    const share = jasmine.createSpy('share').and.returnValue(of({ result: false }));
    component._AppTransactionServiceProxy = { shareTransactionByMessage: share };
    component.showMainSpinner = jasmine.createSpy();
    component.hideMainSpinner = jasmine.createSpy();

    component.shareTransaction();

    expect(share).toHaveBeenCalledWith(jasmine.objectContaining({
      transactionId: 1,
      transactionSharing: [jasmine.objectContaining({
        sharedUserId: 200, sharedTenantId: 2, contactSSIN: 'person', companySSIN: 'company'
      })]
    }));
    expect(component.hideMainSpinner).toHaveBeenCalled();
  });
});
